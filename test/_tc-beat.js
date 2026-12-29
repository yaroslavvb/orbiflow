// Time that moves the colours by itself ("Time + Color", its tab Coupled; `step` in src/tc-store.js), as its tests look at it: the assignments that can stand beside a step on each surface of the
// catalogue, and the two laws, read off what the nozzles of the Jets give and off what the scrolls of the Swirls show:
//     ink(x, t + a beat)       = ρˢ · ink(x, t)                       ρ: every colour one on
//     ink(g x, ±t + τ(g) T)    = σ(g) · ink(x, t)                     T: as many beats as it takes until every colour is back
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { baseFluidDomain, buildFluidDomain, foldPoint, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcImages, tcInfo, tcSet, tcText } from '../src/tc-store.js';
import { tcGens, tcGroup, tcLocate, tcRows, tcTurnings } from '../src/tc-kernel.js';
import { apply3, mod, offsetsNear, offsetsOpen, offsetsWith, permId, permShift } from '../src/tc-group.js';
import { crossInk } from '../src/color-sym.js';
import { buildJets, jetPackets, tcInk } from '../src/jets.js';
import { clockAt, clockCopies, clockDist, clocksOn } from '../src/clocks.js';
import { apply, mul } from '../src/hyp.js';
import { sheetsOf } from '../src/tc-inks.js';
import { precoded } from '../tools/jets-list.mjs';
import { framesOf, permOfPlace } from './_tc-piece.js';

const wrap = (x) => x - Math.round(x), far = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));

/** The surfaces of the catalogue, with the plane, the point and the dihedral rosettes, that have a coloring to be given: { sig, m, base (its own piece), k (how many generators) }. */
export function* surfaces(pick = () => true) {
  for (const [i, sig] of [...new Set([...precoded(), '1', '•', '2•', '*•', '*6•'])].entries()) {
    if (!pick(sig, i)) continue;
    const m = makeModel(sig);
    tcClear();
    const base = m && baseFluidDomain(m);
    if (base && !m.st.colorSym) yield { sig, i, m, base, k: tcGroup(base) ? tcGens(base, 0).length : 0 };
  }
}
/**
 * What can stand beside a step of `n` colours on that surface: nothing; the least offset in the colours; the least in halves, thirds or quarters of the period; both; and with `turned` a generator that turns time round, with the
 * offsets nearest to none. { what, a }, a: the fields of the assignment.
 */
export function* besides({ base, k }, n, turned = false) {
  yield { what: 'alone', a: {} };
  if (!k) return;
  const rows = tcRows(base, 0), zero = new Array(k).fill(0);
  const least = (q) => { for (let i = 0; i < k; i++) { const v = offsetsOpen(rows, k, q, i).find((y) => y); if (v) return offsetsWith(rows, zero, q, i, v); } return null; };
  const col = least(n), time = [2, 3, 4].map((q) => [q, least(q)]).find(([, t]) => t);
  if (col) yield { what: 'colors', a: { col } };
  if (time) yield { what: 'times', a: { m: time[0], time: time[1] } };
  if (col && time) yield { what: 'both', a: { col, m: time[0], time: time[1] } };
  if (!turned) return;
  const rev = tcTurnings(base, 0, 64).list.find((v) => v.some(Boolean));
  if (rev) yield { what: 'reversal', a: { m: 2, rev, time: offsetsNear(tcRows(base, 0, rev), zero, 2) } };
  if (rev && col) yield { what: 'reversal and colors', a: { col, m: 4, rev, time: offsetsNear(tcRows(base, 0, rev), zero.map((_, i) => i % 4), 4) } };
}
/** It is put on the surface m: its text. */
export function putOn(m, a) {
  tcSet({ sig: tcSigOf(m), set: 0, n: 1, generic: false, col: [], perms: [], step: 0, m: 1, time: [], rev: [], ...a });
  return tcText();
}
/** The Jets with the assignment `a` on the surface: { d (the fluid's piece), set, gens, images, text }, or { problem }. */
export function jetsUnder({ m, base, k }, a) {
  const text = putOn(m, a), d = buildFluidDomain(m), gens = k ? tcGens(base, a.set || 0) : [];
  return d?.tc ? { d, set: buildJets(m, d), gens, images: tcImages({ ...a, n: a.n, col: a.col || [], perms: [], time: a.time || [], rev: a.rev || [], m: a.m || 1 }, gens.length), text } : { problem: tcInfo().problem || 'no plan', text };
}

// ---- the Jets
/** The nozzle `o`, or a well of several arrivals, with every ink it has moved on by the permutation of their numbers. The number is the one that the page says it has (`tccNow`, in its first round), so this says as well what that is worth. */
export function inInks(d, o, perm) {
  if (o.tccNow === undefined) return { ...o };
  const { n, step, beats } = d.tc, at = (k) => { const c = perm[mod(o.tccNow + k * step, n)]; return d.times ? d.colorSym.inks[c] : tcInk(n, c); };
  const all = (list) => list?.map((p) => inInks(d, p, perm));
  return { ...o, hue: at(0), hues: step ? Array.from({ length: beats }, (_, k) => at(k)) : undefined, ...(o.phases ? { phases: all(o.phases) } : null), ...(o.phasesBack ? { phasesBack: all(o.phasesBack) } : null) };
}
/** What one nozzle gives by itself at the time t: its packet, or null. (A step of a twentieth of a second, for it to throw its sparks) */
export function gives(set, o, isWell, t) {
  const one = { ...o, sparkAcc: 0 };
  return jetPackets({ ...set, tick: 0, jets: isWell ? [] : [one], wells: isWell ? [one] : [] }, t, 1 / 20)[0] || null;
}
/** How hard it pushes, along its aim and across it. (a well does not) */
function pushOf(kind, o, pk) {
  if (pk.inkOnly) return [0, 0];
  const solve = (a, l, v) => { const det = a[0] * l[1] - a[1] * l[0]; return [(v[0] * l[1] - v[1] * l[0]) / det, (a[0] * v[1] - a[1] * v[0]) / det]; };
  if (kind === 'E') return solve(o.ahead, o.left, pk.v);
  const c = o.copies[0], { v } = pk.copies[0], dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  return kind === 'H' ? solve(c.a, c.l, v) : [dot(v, c.a) / dot(c.a, c.a), dot(v, c.l) / dot(c.l, c.l)];
}
/** How far two packets are apart: in ink, width, push and the tint of the sparks. (`ways`: the ink of a step before too, where both nozzles run the same way) */
export function apart(kind, [o, p], [o2, p2], ways = true) {
  if (!p || !p2) return p === p2 ? 0 : 1;
  const u = pushOf(kind, o, p), w = pushOf(kind, o2, p2), big = 1 + Math.hypot(...u);
  return Math.max(far(p.color, p2.color), ways && p.colorWas ? far(p.colorWas, p2.colorWas) : 0, Math.abs(p.dyeRadius - p2.dyeRadius) / (1e-9 + p.dyeRadius), Math.hypot(u[0] - w[0], u[1] - w[1]) / big,
    Math.abs((p.sparks || 0) - (p2.sparks || 0)), p.sparkTint && p2.sparkTint ? far(p.sparkTint, p2.sparkTint) : 0);
}

/** Where a nozzle stands, and a well where the first of its copies does. */
const placeOf = (d, o) => (d.kind === 'H' ? o.q || o.copies[0].q : d.kind === 'S' ? o.p || o.copies[0].p : [o.uv[0] * d.e1[0] + o.uv[1] * d.e2[0], o.uv[0] * d.e1[1] + o.uv[1] * d.e2[1], 1]);
/** Every way from the place a to the place b of a hyperbolic piece, over an edge that they lie on too: how each shows the colours and which sheet it is on ([turned, flipped, sheet]). */
function waysTo(d, a, b, perm, near, deep = 2) {
  if (Math.hypot(a[0] - b[0], a[1] - b[1]) / (1 + a[2]) < near) return [perm];
  if (!deep) return [];
  return d.walls.filter(({ w }) => a[2] * w[2] - a[0] * w[0] - a[1] * w[1] < a[2] * (1 + 0.1 * near)).flatMap((w) => waysTo(d, apply(w.gInv, a), b, d.times ? crossInk(d.colorSym, perm, w.colorSwap) : perm, near, deep - 1));
}
/** The nozzles of the list, jets or wells, that the symmetry g of the surface carries `o` onto, each with how the colours are shown there: [{ o, perm }]. (`from`: the piece that `o` is laid on, where that is another one of the surface) */
export function carriedOnto(d, g, o, list, from = d) {
  const { n } = d.tc, id = permId(n), of = list.filter((x) => (o.key === undefined ? x.src === o.src : x.key === o.key));
  if (d.kind === 'H') {
    const { into } = framesOf(d), home = [0, 0, o.inkAt?.[2] || 0], f = foldPoint(d, apply(mul(into(g.M), framesOf(from).Si), placeOf(from, o)), 400, home), sheets = sheetsOf(d);
    for (const near of [1e-5, 2e-3]) {
      const hits = of.flatMap((x) => waysTo(d, f.q, placeOf(d, x), d.times ? f.colorPerm : home, near).filter((perm) => !sheets || perm[2] === (x.inkAt?.[2] || 0)).map((perm) => ({ o: x, perm: d.times ? permOfPlace(n, perm) : id })));
      if (hits.length) return hits;
    }
    return [];
  }
  const at = apply3(g.M, placeOf(from, o));
  if (d.kind === 'S') return of.filter((x) => d.group.some((M) => far(apply3(M, at), placeOf(d, x)) < 1e-6)).map((x) => ({ o: x, perm: id }));
  const uv = [d.inv[0] * at[0] + d.inv[1] * at[1], d.inv[2] * at[0] + d.inv[3] * at[1]], size = Math.hypot(d.e1[0], d.e1[1]);
  return of.filter((x) => d.syms.some((s) => {
    const du = wrap(s.M[0] * uv[0] + s.M[1] * uv[1] + s.t[0] - x.uv[0]), dv = wrap(s.M[2] * uv[0] + s.M[3] * uv[1] + s.t[1] - x.uv[1]);
    return Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]) < 1e-6 * size;
  })).map((x) => ({ o: x, perm: id }));
}

/**
 * Holds what the nozzles of `set` give to both laws, at each of the moments: a beat later the same in the ink that is `step` on, and what a generator carries a nozzle onto gives what that one gave, in the generator's colour and at the time that it says.
 * { beats, copies: how many pairs of packets were held to each; lost: nozzles that the surface's own nozzles do not come back onto either }
 */
export function holdJets({ d, set, gens, images }, moments, label) {
  const { n, step, beats, m, period } = d.tc, { kind } = d, T = beats * period, on = permShift(n, step), id = permId(n), told = { beats: 0, copies: 0, lost: 0 };
  const all = [...set.jets.map((o) => [o, false]), ...set.wells.map((o) => [o, true])];
  for (const [o, isWell] of all) {
    const own = inInks(d, o, id), next = inInks(d, o, on);
    for (const t of moments) {
      const now = gives(set, o, isWell, t);
      assert.ok(apart(kind, [o, now], [o, gives(set, own, isWell, t)]) < 1e-9, `${label}: ${o.name} has the ink of its number at ${t} s`);
      const e = apart(kind, [o, gives(set, o, isWell, t + period)], [o, gives(set, next, isWell, t)]);
      assert.ok(e < 1e-6, `${label}: a beat after ${t} s ${o.name} does the same in the ink ${step} on (${e.toFixed(4)} off)`);
      told.beats++;
    }
  }
  gens.forEach((g, i) => {
    const { p, t: by, r } = images[i], then = (t) => (r ? -t : t) + (by / m) * T;
    for (const [o, isWell] of all) {
      const hits = carriedOnto(d, g, o, isWell ? set.wells : set.jets), seen = inInks(d, o, p);
      if (!hits.length) { told.lost++; continue; }
      const kinds = hits.map((h) => ({ ...h, as: inInks(d, h.o, h.perm) }));
      // (a well that stands on an edge is a place of either side of it: one of the ways to it is the one that is meant)
      const e = Math.min(...kinds.map(({ o: x, as }) => Math.max(...moments.map((t) => apart(kind, [o, gives(set, seen, isWell, t)], [x, gives(set, as, isWell, then(t))], !r)))));
      assert.ok(e < 1e-6, `${label}: ${g.name || `generator ${i}`} carries ${o.name} onto ${hits[0].o.name}, which does the same ${r ? 'backwards, ' : ''}${by}/${m} of the period later in its colour (${e.toFixed(4)} off)`);
      told.copies += moments.length;
    }
  });
  return told;
}

// ---- the Swirls
/** The scrolls with the assignment `a` on the surface: { set, tc, gens, images, text }, or { problem }. */
export function scrollsUnder({ m, base, k }, a) {
  const text = putOn(m, a), plan = tcPlanOn(m, base), set = plan?.tc && clocksOn(base, tcGroup(base), plan.tc), gens = k ? tcGens(base, a.set || 0) : [];
  return set ? { set, tc: plan.tc, gens, images: tcImages({ ...a, col: a.col || [], perms: [], time: a.time || [], rev: a.rev || [], m: a.m || 1 }, gens.length), text } : { problem: tcInfo().problem || 'no plan', text };
}
/** Holds what the scrolls show to both laws, at places on some copies and at each of the moments, the colour of the empty part too. How many places were looked at, and how many of them were on a full part or an empty one. */
export function holdScrolls({ set, tc, gens, images }, moments, label) {
  const { kind, n, step, beats, m, period } = set, T = beats * period, told = { looks: 0, full: 0, empty: 0, apart: 0 };
  const fix = (x) => (kind === 'H' ? [x[0], x[1], Math.hypot(1, x[0], x[1])] : kind === 'S' ? x.map((v) => v / Math.hypot(...x)) : [x[0], x[1], 1]);
  const near = (M) => clockDist(kind, fix(apply3(M, set.q)), set.q) < (kind === 'E' ? 1.6 * set.scale : kind === 'H' ? 2.2 : 4);
  const places = clockCopies(set, near, null, 40).slice(0, 8).flatMap((c) => [[0, 0], [0.3, 0.42], [-0.28, -0.4], [-0.1, 0.55]].map((p) => fix(apply3(c.M, set.lay([p])[0]))));
  const at = (x, t) => clockAt(set, (_, p) => tcLocate(set.tc, p), x, t), moved = (perm, c) => (n > 1 ? perm[c] : c);
  const hold = (here, there, perm, what) => {
    assert.equal(there.inside, here.inside, `${label}: ${what}: on a scroll there as here`);
    assert.equal(there.full, here.full, `${label}: ${what}: full there as here`);
    assert.deepEqual([there.colour, there.empty], [moved(perm, here.colour), moved(perm, here.empty)], `${label}: ${what}: its full part and its empty one in the colours that they go to`);
    told.looks++; if (here.inside) { if (here.full) told.full++; else told.empty++; if (here.empty !== here.colour) told.apart++; }
  };
  for (const x of places) for (const t of moments) {
    const here = at(x, t);
    hold(here, at(x, t + period), permShift(n, step), `a beat after ${t} s`);
    gens.forEach((g, i) => hold(here, at(fix(apply3(g.M, x)), (images[i].r ? -t : t) + (images[i].t / m) * T), images[i].p, `${g.name || `generator ${i}`}, ${images[i].t}/${m} of the period after ${images[i].r ? '−' : ''}${t} s`));
  }
  assert.ok(tc.N === set.N && set.flow.length === set.N, `${label}: a kind for each value`);
  return told;
}
