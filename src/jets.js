// jets.js — the Jets: continuous feature-driven fluid nozzles & wells (`fill` vs `glow` looks). A surface's jets and wells laid on
// the fluid's piece, each with the copies the engine needs, its ink and its name, and handed on from one laying to the next.
// Where they stand, what they emit and how they look have files of their own, given out here too. Pure ES module (zero
// DOM/WebGL).

import { mul, apply, mdot, toDisc, rot, tx, TAU } from './hyp.js';
import { foldPoint } from './fluid-domain-fold.js';
import { nearbySplatCopies, nearbySplatCopiesS, nearbySplatCopies2, nearbySplatCopiesS2, tangentBasis, MAX_SPLAT_COPIES } from './fluid-domain-copies.js';
import { torusUv } from './fluid-domain-flat.js';
import { slotsFor, permCode } from './color-sym.js';
import { tcColorOf, TC_MAX_JETS } from './tc-kernel.js';
import { JET_INKS, tcInk } from './ink-palette.js';
import { cellAt, jetRadius, euclidSymDist, jetNozzles } from './jet-nozzles.js';
import { MAX_JETS, MAX_WELLS, TC_MAX_WELLS, TUNE, clamp } from './jet-look.js';
import { tcNozzles } from './jet-copies.js';
export { MAX_JETS, MAX_WELLS, TC_MAX_WELLS, TUNE, JET_LOOKS, JET_ENGINE, setJetLook, jetLook } from './jet-look.js';
export { jetAnchors } from './jet-anchors.js';
export { cellAt, ROSETTE_NOZZLE, ROSETTE_RING, jetRadius, jetBase, bodyArea, jetFrames, jetNozzles } from './jet-nozzles.js';
export { inkOfJet, WELL_SEC, wellColor, jetColor, FLASH_SEC, FLASH_UP, FLASH_DOWN, WELL_FLASH_SEC, WELL_ON, jetFlash, jetDarkMix, tcClock, SPARK_WELL_ON, SPARK_EMITTERS, sparkTint, wellPhase, jetPackets } from './jet-packets.js';

export { JET_INKS, tcInk, tcRecolour } from './ink-palette.js';
export { TC_MAX_JETS } from './tc-kernel.js';

/**
 * The jets of a surface, ready to emit: each nozzle folded into the fluid's domain, with the copies the engine
 * needs for its two basis directions (ahead, and to the frame's own left).
 */
export function buildJets(model, domain, sc = null) {
  if (!model || !domain || model.kind === 'B') return { kind: domain ? domain.kind : 'B', key: '', radius: 0, jets: [], wells: [] };
  const K = domain.kind, jets = [];
  // (which of a nozzle's copies are places of their own. A domain that is not exact, as that of oooo, hands the
  // nozzle itself back several times, a thousandth of its radius apart: five jets in one, and five times the push.)
  // (the nearest to the nozzle first, so that of the nozzle's own copies the exact one is the one kept)
  const distinctCopies = (copies, key, isHyp, lim, at) => {
    const n = copies.length, at0 = at[0], at1 = at[1], at2 = at[2];
    const order = new Array(n);
    const keyVal = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      order[i] = i;
      const v = copies[i][key];
      keyVal[i] = isHyp ? (at2 * v[2] - at0 * v[0] - at1 * v[1]) : (at0 * v[0] + at1 * v[1] + at2 * v[2]);
    }
    order.sort((x, y) => isHyp ? (keyVal[x] - keyVal[y]) : (keyVal[y] - keyVal[x]));
    const keep = [];
    for (let oi = 0; oi < n; oi++) {
      const ci = copies[order[oi]], vi = ci[key];
      const v0 = vi[0], v1 = vi[1], v2 = vi[2];
      let dup = false;
      for (let j = 0; j < keep.length; j++) {
        const vk = keep[j][key];
        const ip = isHyp ? (v2 * vk[2] - v0 * vk[0] - v1 * vk[1]) : (v0 * vk[0] + v1 * vk[1] + v2 * vk[2]);
        if (isHyp ? (ip < lim) : (ip > lim)) { dup = true; break; }
      }
      if (!dup) keep.push(ci);
    }
    return keep;
  };
  const distinctH = (copies, r, at) => distinctCopies(copies, 'q', true, Math.cosh(0.5 * r), at);
  const distinctS = (copies, r, at) => distinctCopies(copies, 'p', false, Math.cos(0.5 * r), at);
  // (a colouring or a timing is on: the nozzles are those of the surface's own piece, each laid once in every copy
  // of it that the fluid's piece holds)
  const tc = domain.tc || null;
  const sources = jetNozzles(model, tc ? tc.base : domain, sc, tc);
  // A cone or mirror corner needs its own orbit. Apply the ordinary source
  // budget per piece, before copying. Coincident wells merge after colouring.
  // Free flows need space for at least one complete orbit. Otherwise the
  // emission loop could stop partway through the copies of its first jet.
  const centres = tc && sources.some(s => s.kind === 'corner' || s.kind === 'cone');
  const maxJets = !tc ? MAX_JETS : Math.max(TC_MAX_JETS, (centres ? MAX_JETS : 1) * tc.N);
  const maxWells = !tc ? MAX_WELLS : centres ? Math.max(TC_MAX_WELLS, MAX_WELLS * tc.N) : TC_MAX_WELLS;
  const nozzles = tc ? tcNozzles(tc, sources, domain.mid, maxJets) : sources;
  const lost = [];
  const sym = K === 'H' && domain.colorSym ? domain.colorSym : null;
  const coded = (copies) => {
    if (sym) for (const c of copies) c.c = permCode(foldPoint(domain, c.q).colorPerm);
    return copies;
  };
  // Wells sit at point features / cusp tips where advection carries zero net ink onto the point itself.
  const wellAt = (wl) => {
    const J = wl.J, R = wl.radius;
    if (!(R > 0) || !(Number.isFinite(J[2]) && Number.isFinite(J[5]) && Number.isFinite(J[8]))) return null;
    if (K === 'H') {
      const q = foldPoint(domain, [J[2], J[5], J[8]]).q, z = toDisc(q);
      if (!(z[0] * z[0] + z[1] * z[1] < 0.9955)) return null;
      // Drop shallow wells where grid cells exceed wellCoarse * R (avoids slider hopping); keep deep cusp wells.
      // (not under a colouring: there every copy of a well stays, or the copies would not be one another's images)
      if (!wl.deep && !tc && cellAt(domain, z) > TUNE.wellCoarse * R) return null;
      const cs = nearbySplatCopies(domain, q, [0, 0], R, MAX_SPLAT_COPIES);
      // Deep cusp wells need tiny dedup threshold so parabolic copies across the Dirichlet wall stay paired.
      const dedupR = wl.deep ? 2e-3 : R;
      return { radius: R, deep: wl.deep || 0, tone: wl.tone || 0, copies: coded(distinctH(cs, dedupR, q).map((c) => ({ q: c.q, v: [0, 0] }))) };
    }
    if (K === 'E') {
      return { radius: R, deep: 0, uv: torusUv(domain, J[2], J[5], 0.02) };
    }
    const p = [J[2], J[5], J[8]], cs = nearbySplatCopiesS(domain, p, [0, 0, 0], R, MAX_SPLAT_COPIES), home = cs.length ? cs[0].p : p;
    return { radius: R, deep: 0, copies: distinctS(cs, R, home).map((c) => ({ p: c.p, v: [0, 0, 0] })) };
  };
  // (a well belongs to its feature, not to the feature's jet: a feature out by the rim, whose jet a stand-in has
  // taken over, keeps its wells where it is)
  const keyOf = (o) => `${o.kind}:${o.fi}:${o.part || 0}`, wells = [];
  for (let ni = 0; ni < nozzles.length && jets.length < maxJets; ni++) {
    const nz = nozzles[ni], J = nz.J, r = nz.radius, i = jets.length;
    if (!J.every(Number.isFinite)) continue;
    const base = { index: i, kind: nz.kind, fi: nz.fi, order: nz.order, part: nz.part || 0, sway: nz.sway, gain: nz.gain, turn: nz.turn || 0, radius: r, base: nz.base || r, sub: nz.sub || 0, up: nz.up || 0 };
    if (tc) { base.tcv = nz.tcv; base.src = nz.src; base.tcc = nz.tcc; base.tct = nz.tct || 0; base.tcr = nz.tcr || 0; }
    if (K === 'H') {
      const f = foldPoint(domain, [J[2], J[5], J[8]]), q = f.q, z = toDisc(q);
      // (under a colouring a copy out where the grid is coarse stays too: its jet is blurred there, and it is there)
      if (!(z[0] * z[0] + z[1] * z[1] < 0.985) || (!tc && cellAt(domain, z) > TUNE.coarse * (nz.base || r))) { lost.push(nz); continue; }
      const tb = tangentBasis(z), t = apply(f.M, [J[0], J[3], J[6]]), l = apply(f.M, [J[1], J[4], J[7]]);
      const ahead = [mdot(t, tb.e1), mdot(t, tb.e2)], left = [mdot(l, tb.e1), mdot(l, tb.e2)];
      jets.push({ ...base, q, ahead, left, copies: coded(distinctH(nearbySplatCopies2(domain, q, ahead, left, r, MAX_SPLAT_COPIES), r, q)) });
    } else if (K === 'E') {
      const na = Math.hypot(J[0], J[3]) || 1, nl = Math.hypot(J[1], J[4]) || 1;
      jets.push({ ...base, uv: torusUv(domain, J[2], J[5], 0.14), ahead: [J[0] / na, J[3] / na], left: [J[1] / nl, J[4] / nl] });
    } else {
      const p = [J[2], J[5], J[8]], rawCopies = nearbySplatCopiesS2(domain, p, [J[0], J[3], J[6]], [J[1], J[4], J[7]], r, MAX_SPLAT_COPIES);
      const home = rawCopies.length ? rawCopies[0].p : p;
      jets.push({ ...base, p: home, copies: distinctS(rawCopies, r, home) });
    }
  }
  // A surface of many handles: its tile runs out to the rim of the disc, where the fluid's grid cannot carry a
  // stream. A feature that stands out there lends its colour to a jet nearer the middle: on a ring round the
  // middle of the fluid's domain, well inside it, each as far from the others as the ring allows, blowing round.
  if (K === 'H' && !tc && lost.length && domain.walls && domain.walls.length) {
    const inr = 0.5 * Math.acosh(Math.max(1, domain.walls[0].w[2])), rho = clamp(0.62 * inr, 0.25, 1.2);
    const placed = jets.map((j) => j.q), N = 24;
    const far = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
    for (const nz of lost) {
      if (jets.length >= Math.min(MAX_JETS, 8)) break;
      let best = null, bd = -1, slot = 0;
      for (let k = 0; k < N; k++) {
        const F = mul(rot((TAU * k) / N), mul(tx(rho), rot(Math.PI / 2 - 0.45))), q = [F[2], F[5], F[8]];
        let d = Infinity; for (const o of placed) d = Math.min(d, far(q, o));
        if (d > bd + 1e-9) { bd = d; best = F; slot = k; }
      }
      if (!best || !(bd > 4 * (nz.base || nz.radius))) break;
      const q = [best[2], best[5], best[8]], z = toDisc(q), r = nz.base || nz.radius;
      const tb = tangentBasis(z), t = [best[0], best[3], best[6]], l = [best[1], best[4], best[7]];
      const ahead = [mdot(t, tb.e1), mdot(t, tb.e2)], left = [mdot(l, tb.e1), mdot(l, tb.e2)];
      const rawCopies = nearbySplatCopies2(domain, q, ahead, left, r, MAX_SPLAT_COPIES);
      placed.push(q);
      jets.push({ index: jets.length, kind: nz.kind, fi: nz.fi, order: nz.order, part: nz.part || 0, sway: 0.45, gain: 1, turn: 0, radius: r, base: r, sub: 0, up: 0, moved: 1, slot, q, ahead, left, copies: distinctH(rawCopies, r, q) });
    }
  }
  // Normalize default-view screen turbulence speed across spheres, wallpapers, friezes, and hyperbolic
  // orbifolds relative to the wallpaper baseline (2222: base=0.056 at scaleE=R/2.35).
  // On S, scale by the hemisphere-to-disc area ratio (1/sqrt(2)) with sqrt-radius scaling (exp=0.5) so
  // low-order spheres (1, x, *, 22, 2*, *22, 33) keep constant nozzle acceleration u^2/(2r) instead of stalling,
  // without blowing up high-order spheres (532, *532).
  // Rosettes keep their own calibrated open-plane reach so streams still light all four corners of the 2.88 plane.
  if (!(K === 'E' && domain.rosette)) {
    const screenScale = K === 'S' ? Math.SQRT1_2 : K === 'E' ? 1 / 2.35 : 0.5;
    const refProd = 0.056 / 2.35;
    const exp = K === 'S' ? 0.5 : 0.82;
    for (const j of jets) {
      const prod = (j.base || j.radius) * screenScale;
      if (prod > 1e-6) {
        const norm = clamp(Math.pow(refProd / prod, exp), 0.28, j.up ? 1.0 : 1.85);
        if (Math.abs(norm - 1) >= 1e-3) j.gain *= norm;
      }
    }
  }
  // (the colours: a feature's own, in the order the page colours its features. The second jet of a cusp keeps its
  // first one's, and so does a jet that stands in for a feature out by the rim; jets that share a feature
  // otherwise, as the corners of one crown, take the next colours free.)
  // (under a colouring the copies of one nozzle are one jet many times over: they share its ink)
  const used = new Set(), own = new Map(), ofSrc = new Map();
  for (const j of jets) {
    if (tc && ofSrc.has(j.src)) { j.ink = ofSrc.get(j.src); continue; }
    if ((j.sub || j.moved) && own.has(j.fi)) { j.ink = own.get(j.fi); if (tc) ofSrc.set(j.src, j.ink); continue; }
    let c = ((j.fi % JET_INKS.length) + JET_INKS.length) % JET_INKS.length;
    for (let s = 0; s < JET_INKS.length && used.has(c); s++) c = (c + 1) % JET_INKS.length;
    used.add(c);
    own.set(j.fi, c);
    j.ink = c;
    if (tc) ofSrc.set(j.src, c);
  }
  // (the name a jet keeps from one laying to the next, carryJets: its feature, which corner of a crown, which of
  // the feature's jets it is, for a stand-in its place on the ring, and under a colouring which copy it is)
  const told = new Map();
  for (const j of jets) {
    const stem = `${j.kind}:${j.fi}:${j.part ? 'c' + j.part : ''}${j.sub ? 's' : ''}${j.moved ? 'm' + j.slot : ''}${tc ? '@' + j.tcv : ''}`, n = told.get(stem) || 0;
    told.set(stem, n + 1);
    j.name = `${stem}:${n}`;
  }
  // (under a colouring a nozzle's wells are taken in every copy or in none)
  let wellsOk = true;
  for (const nz of nozzles) {
    const list = nz.wells || [];
    if (tc && nz.tcv === 0) wellsOk = wells.length + tc.N * list.length <= maxWells;
    if (tc && !wellsOk) continue;
    for (const wl of list) {
      if (wells.length >= maxWells) break;
      const w = wellAt(wl);
      if (w && (w.uv || (w.copies && w.copies.length))) wells.push({ ...w, key: keyOf(nz), fi: nz.fi, ...(tc ? { tcv: nz.tcv, src: nz.src, tcc: nz.tcc, tct: nz.tct || 0, tcr: nz.tcr || 0 } : null) });
    }
  }
  // (a well's ink is its feature's: that of the feature's first jet, or of the jet that stands in for it)
  const inkOf = new Map(), toldW = new Map();
  for (const j of jets) if (!inkOf.has(keyOf(j))) inkOf.set(keyOf(j), j.ink);
  wells.forEach((w, i) => {
    const n = toldW.get(w.key) || 0;
    toldW.set(w.key, n + 1);
    w.index = i;
    w.name = `well:${w.key}:${n}`;
    w.ink = inkOf.has(w.key) ? inkOf.get(w.key) : own.has(w.fi) ? own.get(w.fi) : ((w.fi % JET_INKS.length) + JET_INKS.length) % JET_INKS.length;
  });
  // A colour symmetry (color-sym.js; his notes of Wed 9 Dec 2026): the three inks are slots that the walls permute,
  // and a jet's own is one that the wall it runs beside keeps, so that the jet and its mirror image, side by side
  // along that wall, are one plume of one colour. `hue` is then the ink the jet is drawn in, in place of its own of
  // JET_INKS, and `cslot` its slot.
  if (sym && sym.inks) {
    const first = new Map();
    jets.forEach((j, i) => { if (!first.has(keyOf(j))) first.set(keyOf(j), i); });
    const slots = slotsFor(domain, jets, wells.map((w) => ({ copies: w.copies, radius: w.radius, of: first.has(w.key) ? first.get(w.key) : -1 })));
    jets.forEach((j, i) => { j.cslot = slots.jets[i]; j.beside = slots.walls[i]; j.hue = sym.inks[j.cslot]; });
    wells.forEach((w, i) => { w.cslot = slots.wells[i]; w.hue = sym.inks[w.cslot]; });
  }
  // A colouring and a timing ("Time + Color", tc-kernel.js): the copy of the value v gives its ink at the time, and
  // where there are colours in the colour, that the value says. `tph`: how far behind the home copy it runs, as a
  // part of the period; `hue`: the ink of its colour, in place of its feature's own.
  // `tback`: its round runs backwards. A value may turn time round (a space-time crystal's symmetry): the copy then
  // does at the time t what the home copy does at −(t − τ T/m), and so do its nozzles: their flash, their sway and
  // the bands of their tones come in the home copy's order turned round. What a nozzle does is laid on the fluid as
  // a push and as ink, and both stand as they are under a film run backwards, so the push is the home copy's own,
  // carried over. The ink that the fluid then carries off does not run backwards: the fluid is not a film. The law
  // holds of what drives the fluid (as the paper has it of a driven crystal's potential), and the Clocks show it whole.
  // (The nozzle's own time at home, `tct` and `tcr`, is a motion of the period's circle too, taken over from the last
  //  piece under a slider: the copy's time is the value's motion after the nozzle's.)
  if (tc) {
    // (colours that no generator moves are no colouring: the jets keep their features' own inks, as under a timing alone)
    const colored = tc.n > 1 && tc.vals.some((v) => v.p.some((x, c) => x !== c));
    for (const o of [...jets, ...wells]) {
      const v = tc.vals[o.tcv], sv = v.r ? -1 : 1;
      o.tph = ((((v.t + sv * (o.tct || 0)) % tc.m) + tc.m) % tc.m) / tc.m;
      o.tback = !!v.r !== !!o.tcr;
      o.tfwd = !v.r;       // (its copy's own time runs forwards: under a film run backwards, only such a copy lays ink)
      if (colored) { o.tccNow = tcColorOf(tc, o.tcv, o.tcc); o.hue = tcInk(tc.n, o.tccNow); }
    }
    // A cone or mirror corner can be fixed in space but shifted in time.
    // Keep one physical site and all its distinct arrival times. mixedTc on
    // the site groups presets as before. On each arrival it means that the
    // *same instant* has conflicting colours, not that later flashes change hue.
    // A copy whose time runs backwards arrives there too, with its round turned
    // round: `phases` are the arrivals that run forwards, `phasesBack` the others.
    const pulseOf = ({ tph, tback, tfwd, tcv, tccNow, hue, ink, fi, tone, mixedTc }) =>
      ({ tph, tback: !!tback, tfwd: !!tfwd, tcv, tccNow, hue, ink, fi, tone, mixedTc });
    const keptWells = [];
    const wellSamePlace = (a, b) => {
      if (Math.abs(a.radius - b.radius) > 1e-6) return false;
      const tol = 0.25 * a.radius;
      if (K === 'H') {
        const qa = a.copies[0]?.q, qb = b.copies[0]?.q;
        return !!(qa && qb && Math.acosh(Math.max(1, qa[2] * qb[2] - qa[0] * qb[0] - qa[1] * qb[1])) < tol);
      }
      if (K === 'S') {
        const pa = a.copies[0]?.p, pb = b.copies[0]?.p;
        return !!(pa && pb && Math.acos(Math.max(-1, Math.min(1, pa[0] * pb[0] + pa[1] * pb[1] + pa[2] * pb[2]))) < tol);
      }
      if (a.uv && b.uv) {
        const syms = domain.syms && domain.syms.length ? domain.syms : [{ M: [1, 0, 0, 1], t: [0, 0] }];
        return syms.some((s) => euclidSymDist(domain, a.uv, b.uv, s) < tol);
      }
      return false;
    };
    for (const w of wells) {
      const prev = keptWells.find((o) => o.key === w.key && wellSamePlace(o, w));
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
        keptWells.push(w);
      }
    }
    keptWells.forEach((w, i) => {
      w.index = i;
      if (!w.phases) return;
      const back = w.phases.filter(p => p.tback).sort((a, b) => a.tph - b.tph);
      if (back.length) { w.phasesBack = back; w.phases = w.phases.filter(p => !p.tback); }
      if (w.phases.length) w.phases.sort((a, b) => a.tph - b.tph); else delete w.phases;
    });
    // A film run backwards (fluid-turn-gl.js): the fluid is one that runs forwards, and what a copy does whose time
    // is turned round is the film's to show, the rounds that arrive at a shared site among it. So under a shown film
    // a site lays the arrivals of the copies that run forwards alone: `fwdOnly` is the site with those (null: it has
    // none, and lays nothing). A site of one arrival says the same by its own `tfwd`.
    if (tc.vals.some((v) => v.r)) {
      for (const w of keptWells) {
        if (!w.phases && !w.phasesBack) continue;
        const a = (w.phases || []).filter((p) => p.tfwd), b = (w.phasesBack || []).filter((p) => p.tfwd);
        w.fwdOnly = a.length || b.length ? { src: w.src, ...(a.length ? { phases: a } : {}), ...(b.length ? { phasesBack: b } : {}) } : null;
      }
    }
    tc.jetPacketsPerStep = jets.length + keptWells.length;
    const coverage = { sources: sources.length, copies: tc.N, expected: sources.length * tc.N, placed: jets.length };
    return { kind: K, key: domain.key || '', radius: jetRadius(tc.base), jets, wells: keptWells, tc: { period: tc.period, n: tc.n, m: tc.m, N: tc.N, text: tc.text, coverage } };
  }
  return { kind: K, key: domain.key || '', radius: jetRadius(domain), jets, wells };
}

/** How long a jet that has just appeared takes to come up to its full push, and how fast a nozzle's width follows a change (seconds). */
export const FADE_SEC = 0.8, WIDTH_SEC = 0.35;

/**
 * A new laying of the jets takes over from the one before. A slider moved, so the fluid's domain was built anew and
 * the jets with it: a jet that was streaming goes on at the strength and the width it had, and one that was not
 * there (the print has just opened; a feature came in from the rim, or went out to it and a stand-in took its
 * place) starts from nothing and comes up over FADE_SEC. Nothing of the jets changes at a stroke.
 */
export function carryJets(prev, next) {
  if (!next || !next.jets) return next;
  const old = new Map();
  if (prev && prev.jets && prev.kind === next.kind) for (const j of prev.jets) old.set(j.name, j);
  for (const j of next.jets) {
    const o = old.get(j.name);
    j.live = o ? (o.live === undefined ? 1 : o.live) : 0;
    j.wide = o ? (o.wide === undefined ? o.radius : o.wide) : j.radius;
  }
  const oldW = new Map();
  if (prev && prev.wells && prev.kind === next.kind) for (const w of prev.wells) oldW.set(w.name, w);
  for (const w of next.wells || []) { const o = oldW.get(w.name); w.live = o ? (o.live === undefined ? 1 : o.live) : 0; }
  if (prev && prev.tick) next.tick = prev.tick;
  return next;
}

/** `dt` seconds of that: the jets that are coming up come up, and a width that changed follows. */
export function easeJets(set, dt) {
  if (!set || !set.jets || !(dt > 0)) return set;
  const k = 1 - Math.exp(-dt / WIDTH_SEC);
  for (const j of set.jets) {
    if (j.live !== undefined && j.live < 1) j.live = Math.min(1, j.live + dt / FADE_SEC);
    if (j.wide !== undefined && j.wide !== j.radius) {
      j.wide += (j.radius - j.wide) * k;
      if (Math.abs(j.wide - j.radius) < 1e-3 * j.radius) j.wide = j.radius;
    }
  }
  for (const w of set.wells || []) if (w.live !== undefined && w.live < 1) w.live = Math.min(1, w.live + dt / FADE_SEC);
  return set;
}
