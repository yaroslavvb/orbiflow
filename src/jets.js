// jets.js — the Jets: continuous feature-driven fluid nozzles & wells (`fill` vs `glow` looks). A surface's jets and wells laid on
// the fluid's piece, each with the copies the engine needs, its ink and its name, and handed on from one laying to the next.
// Where they stand, what they emit and how they look have files of their own, given out here too. Pure ES module (zero
// DOM/WebGL).

import { apply, dist, mdot, mul, toDisc } from './hyp.js';
import { clamp } from './gl-math.js';
import { foldPoint } from './fluid-domain-fold.js';
import { codeCopies, nearbySplatCopies, nearbySplatCopiesS, nearbySplatCopies2, nearbySplatCopiesS2, tangentBasis, MAX_SPLAT_COPIES } from './fluid-domain-copies.js';
import { torusUv } from './fluid-domain-flat.js';
import { slotsFor } from './color-sym.js';
import { copiesOn, isAlone, onPiece, inksRound } from './tc-inks.js';
import { shapeOfKey } from './fluid-domain-key.js';
import { TC_MAX_JETS } from './tc-kernel.js';
import { JET_INKS } from './ink-palette.js';
import { MAX_BETWEEN, isBetween } from './jet-between.js';
import { cellAt, gridCarries, jetRadius, jetNozzles } from './jet-nozzles.js';
import { MAX_JETS, MAX_WELLS, TC_MAX_WELLS, TUNE } from './jet-look.js';
import { placeAhead, tellNozzles, tcNozzles, timedJets } from './jet-copies.js';
export { MAX_JETS, MAX_WELLS, TC_MAX_WELLS, TUNE, JET_LOOKS, JET_ENGINE, setJetLook, jetLook } from './jet-look.js';
export { jetAnchors } from './jet-anchors.js';
export { cellAt, ROSETTE_NOZZLE, ROSETTE_RING, jetRadius, jetBase, bodyArea, jetFrames, jetNozzles, featureNozzles } from './jet-nozzles.js';
export { inkOfJet, WELL_SEC, wellColor, jetColor, FLASH_SEC, FLASH_UP, FLASH_DOWN, WELL_FLASH_SEC, WELL_ON, jetFlash, jetDarkMix, tcClock, SPARK_WELL_ON, SPARK_EMITTERS, sparkTint, wellPhase, jetPackets } from './jet-packets.js';

export { JET_INKS, tcInk, tcRecolour } from './ink-palette.js';
export { TC_MAX_JETS } from './tc-kernel.js';

/**
 * The jets of a surface, ready to emit: each nozzle folded into the fluid's domain, with the copies the engine
 * needs for its two basis directions (ahead, and to the frame's own left); and the wells of ink on its features.
 */
export function buildJets(model, domain, sc = null) {
  if (!model || !domain || model.kind === 'B') return { kind: domain ? domain.kind : 'B', key: '', radius: 0, jets: [], wells: [] };
  // (a colouring or a timing is on: the nozzles are those of the surface's own piece, each laid once in every copy
  // of it that the fluid's piece holds)
  // (or once, where one copy is all that it holds and its walls carry the colours, tc-inks.js: then they are the jets of the surface without the colours)
  // (and a piece about another place than the surface's own has the nozzles of that one, each as wide as there: toldAbout)
  const tc = domain.tc || null, copies = copiesOn(domain), own = tc ? tc.base : domain.own ?? domain;
  const sources = jetNozzles(model, own, sc, tc);
  const most = budgetOf(sources, isAlone(domain) ? null : tc, copies);
  // (a place between the features that has no nozzle just now is told what it would have, and is not laid)
  const nozzles = tc ? onPiece(domain, tcNozzles(tc, sources, domain.mid, (most.jets * tc.N) / copies)).filter((nz) => nz.share !== 0) : domain.own ? toldAbout(domain, sources) : sources;

  const jets = layJets(domain, nozzles, most.jets);
  evenSpeeds(domain, jets);
  if (domain.kind === 'H') keepNear(domain, jets);
  const inks = inkJets(jets, tc);
  nameJets(jets, tc);
  const wells = layWells(domain, nozzles, most.wells);
  nameWells(jets, wells, inks);
  if (domain.kind === 'H' && !tc && domain.colorSym && domain.colorSym.inks) inkBySlots(domain, jets, wells);
  // (two steps may wait together, and the engine's queue keeps room for that many of a surface that says so: fluid-gl.js, queueSplat)
  if (!tc && jets.length + wells.length > 24) domain.jetPacketsPerStep = jets.length + wells.length;
  const set = { kind: domain.kind, key: domain.key || '', radius: jetRadius(own), jets, wells };
  return tc ? timedJets(domain, set, sources.filter((nz) => nz.share !== 0).length) : set;
}

/**
 * The nozzles `sources` of the surface's own piece as a piece of it about another place has them (fluid-domain.js, pieceAbout): as wide as there, and with a jet and a well where that one's grid has room for them (`dry`: it has none for this jet). Asked of the
 * new grid a jet of the Pattern would be missing on the closed shape, or stand elsewhere there: on oo the widest differed by half, for how wide one is goes by the cells about it.
 */
const toldAbout = ({ own, mid }, sources) => sources.map((nz) => ({
  ...nz, J: mul(mid, nz.J), dry: !(nz.J.every(Number.isFinite) && isCarried(own, toDisc(foldJet(own, nz.J).q))),
  wells: (nz.wells || []).filter((wl) => holdsWell(own, wl)).map((wl) => ({ ...wl, J: mul(mid, wl.J) })),
}));

/** What each jet has is told on the piece of a plan that no jets are laid for, as the Scrolls' or the Clocks' is, right before a cut and right after it: the next piece looks it up there (page-time-color.js, countOn). */
export function tellJets(model, tc) {
  if (tc?.each.of.size || tc?.each.word || tc?.each.had || tc?.prev?.tc.laid) tellNozzles(tc, jetNozzles(model, tc.base, null, tc));
}
/**
 * And as such a plan is made, where an address has said it, or it is another assignment that has a half of the last one: for the address, and for a third that comes before the Jets are up. Not where each has by itself what it has. (Under the Clocks a time that was put on
 * beside the colours took `each=` out of the address, and with the next press on the card up to 9 of the 12 jets of 3333 lost the colours that a cut had left them)
 */
export function tellJetsOnce(model, tc) {
  const { told, word, had } = tc.each;
  if (!told.length && (word || (had && had.plain !== shapeOfKey(tc.base.key)))) tellJets(model, tc);
}

/** How many jets and wells the piece may have, with so many `copies` of the surface's own on it. (No `tc`: each has a grid to itself, and all that the surface has without the offsets.) */
function budgetOf(sources, tc, copies = tc?.N) {
  if (!tc) return { jets: copies * (MAX_JETS + MAX_BETWEEN), wells: copies * MAX_WELLS };
  // A cone or mirror corner needs its own orbit. Apply the ordinary source
  // budget per piece, before copying. Coincident wells merge after colouring.
  const centres = sources.some(s => s.kind === 'corner' || s.kind === 'cone');
  return {
    // (each copy as many as the piece has by itself, and more of those between the features as long as all together are not too many. Until Sun 27 Dec 2026 a surface
    // of handles, cusps or mirrors alone had room for 36 in all: of oo's four one was left at 24 copies)
    jets: copies * Math.max(MAX_JETS, Math.floor(TC_MAX_JETS / copies)),
    wells: centres ? Math.max(TC_MAX_WELLS, MAX_WELLS * copies) : TC_MAX_WELLS,
  };
}

/**
 * Which of a nozzle's copies are places of their own. A domain that is not exact, as that of oooo, hands the
 * nozzle itself back several times, a thousandth of its radius apart: five jets in one, and five times the push.
 * (The nearest to the nozzle, `at`, first, so that of the nozzle's own copies the exact one is the one kept. Where the piece has sheets, a place on two of them is two: `on`, fluid-domain-copies.js.)
 */
function distinctCopies(copies, key, isHyp, lim, at) {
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
      if ((isHyp ? (ip < lim) : (ip > lim)) && (ci.on || 0) === (keep[j].on || 0)) { dup = true; break; }
    }
    if (!dup) keep.push(ci);
  }
  return keep;
}
const distinctH = (copies, r, at) => distinctCopies(copies, 'q', true, Math.cosh(0.5 * r), at);
const distinctS = (copies, r, at) => distinctCopies(copies, 'p', false, Math.cos(0.5 * r), at);

/** The two directions of a frame on the hyperboloid, its heading `t` and its left `l`, in the basis at the point z of the disc. */
function pushesAt(z, t, l) {
  const tb = tangentBasis(z);
  return { ahead: [mdot(t, tb.e1), mdot(t, tb.e2)], left: [mdot(l, tb.e1), mdot(l, tb.e2)] };
}

/** What a jet or a well has of the copy that its nozzle `nz` was laid in (tcNozzles). `beatBy`: the number that a jet has its beat by (jet-packets.js): which nozzle it is of, or the number that is a place's own, whatever others there are (jet-between.js). */
const copyOf = (nz) => ({ tcv: nz.tcv, src: nz.src, beatBy: nz.index ?? nz.src, tcc: nz.tcc, tct: nz.tct || 0, tcr: nz.tcr || 0 });

/**
 * Where on the piece the jet J is laid (foldPoint). One that stands on a wall over which the colors or the times change is laid in the copy that it blows into, as it is told (placeAhead, jet-copies.js). By its place alone it was a matter of rounding, and each
 * side of the wall had its half of the ball, and of its stream, in an ink of its own: one ball in each funnel of ff in three colors (seen Tue 29 Dec 2026).
 */
function foldJet(domain, J) {
  const f = foldPoint(domain, [J[2], J[5], J[8]]), [x, y, z] = f.q;
  return domain.times && domain.walls.some(({ w, colorSwap }) => colorSwap && Math.abs(z * w[2] - x * w[0] - y * w[1] - z) < 1e-6 * z) ? foldPoint(domain, placeAhead(J)) : f;
}

/**
 * A jet that is one plume with its image in a mirror (`plume`: jet-nozzles.js, plumeWith) told how far that mirror is, `off`, and which way it is from each of its copies, or on a flat piece from its one place in the piece's own coordinates: `to`, a unit
 * long on the surface. For its ink goes that way where it is narrow (jet-packets.js, inkPlaces). And `behind`: how much of that way lies behind the jet, in its own radii: all of it beside a mirror by itself, from which it blows away, and little at a corner.
 */
function tellMirror(domain, jet, { to: [x, y], off }) {
  const way = ({ a, l }) => a.map((v, i) => x * v + y * l[i]);
  jet.off = off; jet.behind = (Math.max(0, -x) * off) / jet.radius;
  if (domain.kind === 'E') { const [a, b, c, d] = domain.inv, [u, v] = way({ a: jet.ahead, l: jet.left }); jet.to = [a * u + b * v, c * u + d * v]; return; }
  for (const c of jet.copies) {
    const to = way(c);
    if (domain.kind === 'S') { c.to = to; continue; }
    const { e1, e2 } = tangentBasis(toDisc(c.q));
    c.to = e1.map((e, i) => to[0] * e + to[1] * e2[i]);
  }
}

/** Can the grid carry a stream from the place z of the piece's disc? Among copies one out where it is coarse stays too: its jet is blurred there, and it is there. (And a piece about another place takes what the surface's own has: toldAbout) */
const isCarried = (domain, z) => z[0] * z[0] + z[1] * z[1] < 0.985 && (!isAlone(domain) || !!domain.own || gridCarries(domain, z));

/** The nozzles laid on the fluid's piece, but for those that stand where its grid cannot carry a stream. */
function layJets(domain, nozzles, maxJets) {
  const K = domain.kind, tc = domain.tc, jets = [];
  for (let ni = 0; ni < nozzles.length && jets.length < maxJets; ni++) {
    const nz = nozzles[ni], J = nz.J, r = nz.radius;
    if (!J.every(Number.isFinite)) continue;
    const base = { index: copiesOn(domain) === 1 ? nz.index ?? jets.length : jets.length, kind: nz.kind, fi: nz.fi, order: nz.order, part: nz.part || 0, sway: nz.sway, gain: nz.gain, turn: nz.turn || 0, radius: r, base: nz.base || r, sub: nz.sub || 0, up: nz.up || 0, ...(tc ? copyOf(nz) : null) };
    if (nz.ink !== undefined) Object.assign(base, { ink: nz.ink, id: nz.id });
    if (K === 'H') {
      const f = foldJet(domain, J), q = f.q, z = toDisc(q);
      if (nz.dry || !isCarried(domain, z)) continue;
      const { ahead, left } = pushesAt(z, apply(f.M, [J[0], J[3], J[6]]), apply(f.M, [J[1], J[4], J[7]]));
      jets.push({ ...base, q, ahead, left, ...(domain.times ? { inkAt: f.colorPerm } : null), copies: codeCopies(domain, distinctH(nearbySplatCopies2(domain, q, ahead, left, r, MAX_SPLAT_COPIES), r, q), f.colorPerm?.[2]) });
    } else if (K === 'E') {
      const na = Math.hypot(J[0], J[3]) || 1, nl = Math.hypot(J[1], J[4]) || 1;
      jets.push({ ...base, uv: torusUv(domain, J[2], J[5], 0.14), ahead: [J[0] / na, J[3] / na], left: [J[1] / nl, J[4] / nl] });
    } else {
      const p = [J[2], J[5], J[8]], rawCopies = nearbySplatCopiesS2(domain, p, [J[0], J[3], J[6]], [J[1], J[4], J[7]], r, MAX_SPLAT_COPIES);
      const home = rawCopies.length ? rawCopies[0].p : p;
      jets.push({ ...base, p: home, copies: distinctS(rawCopies, r, home) });
    }
    if (nz.plume) tellMirror(domain, jets.at(-1), nz.plume);
  }
  return jets;
}

/**
 * Normalize default-view screen turbulence speed across spheres, wallpapers, friezes, and hyperbolic
 * orbifolds relative to the wallpaper baseline (2222: base=0.056 at scaleE=R/2.35).
 * On S, scale by the hemisphere-to-disc area ratio (1/sqrt(2)) with sqrt-radius scaling (exp=0.5) so
 * low-order spheres (1, x, *, 22, 2*, *22, 33) keep constant nozzle acceleration u^2/(2r) instead of stalling,
 * without blowing up high-order spheres (532, *532).
 * Rosettes keep their own calibrated open-plane reach so streams still light all four corners of the 2.88 plane.
 */
function evenSpeeds(domain, jets) {
  const K = domain.kind;
  if (K === 'E' && domain.rosette) return;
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

/**
 * Of the jets between the features the copies whose push comes to the piece, and no more. A large piece was handed twelve of each of its sixty jets, and lays eighty in a pass over its grid. As far as a push is felt, and more, are five
 * radii of its nozzle, or five cells of the grid where it stands if these are wider. (How far a copy is beyond a wall is told by the image `w` of the piece's middle, for the wall stands half way to that.)
 */
function keepNear(domain, jets) {
  for (const j of jets) if (isBetween(j)) {
    const far = Math.sinh(5 * Math.max(j.radius, cellAt(domain, toDisc(j.q))));
    j.copies = j.copies.filter(({ q }) => domain.walls.every(({ w }) => q[2] * (1 - w[2]) + q[0] * w[0] + q[1] * w[1] <= far * Math.sqrt(2 * (w[2] - 1))));
  }
}

/** The number in JET_INKS of the feature fi's own ink. */
const inkNumber = (fi) => ((fi % JET_INKS.length) + JET_INKS.length) % JET_INKS.length;

/**
 * The colours: a feature's own, in the order the page colours its features. The second jet of a cusp keeps its
 * first one's; jets that share a feature otherwise, as the corners of one crown, take the next colours free. Gives which feature got which.
 * (Under a colouring the copies of one nozzle are one jet many times over: they share its ink.)
 */
function inkJets(jets, tc) {
  const used = new Set(), own = new Map(), ofSrc = new Map();
  for (const j of jets) {
    if (j.ink !== undefined) continue;             // (one between the features has its own: jet-between.js)
    if (tc && ofSrc.has(j.src)) { j.ink = ofSrc.get(j.src); continue; }
    if (j.sub && own.has(j.fi)) { j.ink = own.get(j.fi); if (tc) ofSrc.set(j.src, j.ink); continue; }
    let c = inkNumber(j.fi);
    for (let s = 0; s < JET_INKS.length && used.has(c); s++) c = (c + 1) % JET_INKS.length;
    used.add(c);
    own.set(j.fi, c);
    j.ink = c;
    if (tc) ofSrc.set(j.src, c);
  }
  return own;
}

/** How many times `key` has been told before, and once more now. */
function countUp(told, key) { const n = told.get(key) || 0; told.set(key, n + 1); return n; }

/**
 * The name a jet keeps from one laying to the next (carryJets): its feature, or the place between the features that it is
 * (`id`, jet-between.js), which corner of a crown, which of the feature's jets it is, and under a colouring which copy it is.
 */
function nameJets(jets, tc) {
  const told = new Map();
  for (const j of jets) {
    const stem = `${j.kind}:${j.id ?? j.fi}:${j.part ? 'c' + j.part : ''}${j.sub ? 's' : ''}${tc ? '@' + j.tcv : ''}`;
    j.name = `${stem}:${countUp(told, stem)}`;
  }
}

/** The feature a nozzle, a jet or a well belongs to. */
const keyOf = (o) => `${o.kind}:${o.fi}:${o.part || 0}`;

/**
 * Has the piece a place for a well at z of its disc? Shallow ones are dropped where a cell of the grid is wider than wellCoarse times their radius (that avoids slider hopping); deep cusp wells are kept. (Not among copies: there every one of a well stays, or
 * the copies would not be one another's images. And a piece about another place takes what the surface's own has: toldAbout)
 */
const takesWell = (domain, z, wl) => z[0] * z[0] + z[1] * z[1] < 0.9955 && !(!wl.deep && isAlone(domain) && !domain.own && cellAt(domain, z) > TUNE.wellCoarse * wl.radius);
const holdsWell = (domain, { J, ...wl }) => takesWell(domain, toDisc(foldPoint(domain, [J[2], J[5], J[8]]).q), wl);

/** One well on the fluid's piece, or null where it has no place there. Wells sit at point features / cusp tips where advection carries zero net ink onto the point itself. */
function layWell(domain, wl) {
  const K = domain.kind, J = wl.J, R = wl.radius;
  if (!(R > 0) || !(Number.isFinite(J[2]) && Number.isFinite(J[5]) && Number.isFinite(J[8]))) return null;
  if (K === 'H') {
    const { q, colorPerm: inkAt } = foldPoint(domain, [J[2], J[5], J[8]]);
    if (!takesWell(domain, toDisc(q), wl)) return null;
    const cs = nearbySplatCopies(domain, q, [0, 0], R, MAX_SPLAT_COPIES);
    // Deep cusp wells need tiny dedup threshold so parabolic copies across the Dirichlet wall stay paired.
    const dedupR = wl.deep ? 2e-3 : R;
    const inks = domain.times ? { inkAt, round: inksRound(domain, q, 0.5 * R) } : null;
    return { radius: R, deep: wl.deep || 0, tone: wl.tone || 0, ...inks, copies: codeCopies(domain, distinctH(cs, dedupR, q).map((c) => ({ q: c.q, v: [0, 0], ...(c.on ? { on: c.on } : null) })), inkAt?.[2]) };
  }
  if (K === 'E') return { radius: R, deep: 0, uv: torusUv(domain, J[2], J[5], 0.02) };
  const p = [J[2], J[5], J[8]], cs = nearbySplatCopiesS(domain, p, [0, 0, 0], R, MAX_SPLAT_COPIES), home = cs.length ? cs[0].p : p;
  return { radius: R, deep: 0, copies: distinctS(cs, R, home).map((c) => ({ p: c.p, v: [0, 0, 0] })) };
}

/** The wells. A well belongs to its feature, not to the feature's jet: a feature out by the rim, whose jet the grid cannot carry, keeps its wells. */
function layWells(domain, nozzles, maxWells) {
  const tc = domain.tc, wells = [];
  // (under a colouring a nozzle's wells are taken in every copy or in none)
  let wellsOk = true;
  for (const nz of nozzles) {
    const list = nz.wells || [];
    if (tc && nz.tcv === 0) wellsOk = wells.length + copiesOn(domain) * list.length <= maxWells;
    if (tc && !wellsOk) continue;
    for (const wl of list) {
      if (wells.length >= maxWells) break;
      const w = layWell(domain, wl);
      if (w && (w.uv || (w.copies && w.copies.length))) wells.push({ ...w, key: keyOf(nz), fi: nz.fi, ...(tc ? copyOf(nz) : null) });
    }
  }
  return wells;
}

/** A well's name, and its ink, which is its feature's: that of the feature's first jet. */
function nameWells(jets, wells, own) {
  const inkOf = new Map(), told = new Map();
  for (const j of jets) if (!inkOf.has(keyOf(j))) inkOf.set(keyOf(j), j.ink);
  wells.forEach((w, i) => {
    w.index = i;
    w.name = `well:${w.key}:${countUp(told, w.key)}`;
    w.ink = inkOf.has(w.key) ? inkOf.get(w.key) : own.has(w.fi) ? own.get(w.fi) : inkNumber(w.fi);
  });
}

/**
 * A colour symmetry (color-sym.js; his notes of Wed 9 Dec 2026): the three inks are slots that the walls permute,
 * and a jet's own is one that the wall it runs beside keeps, so that the jet and its mirror image, side by side
 * along that wall, are one plume of one colour. `hue` is then the ink the jet is drawn in, in place of its own of
 * JET_INKS, and `cslot` its slot.
 */
function inkBySlots(domain, jets, wells) {
  const { inks } = domain.colorSym, first = new Map();
  jets.forEach((j, i) => { if (!first.has(keyOf(j))) first.set(keyOf(j), i); });
  const slots = slotsFor(domain, jets, wells.map((w) => ({ copies: w.copies, radius: w.radius, of: first.has(w.key) ? first.get(w.key) : -1 })));
  jets.forEach((j, i) => { j.cslot = slots.jets[i]; j.beside = slots.walls[i]; j.hue = inks[j.cslot]; });
  wells.forEach((w, i) => { w.cslot = slots.wells[i]; w.hue = inks[w.cslot]; });
}

/** How long a jet that has just appeared takes to come up to its full push, and how fast a nozzle's width follows a change (seconds). */
export const FADE_SEC = 0.8, WIDTH_SEC = 0.35;

/**
 * A new laying of the jets takes over from the one before. A slider moved, so the fluid's domain was built anew and
 * the jets with it: a jet that was streaming goes on at the strength and the width it had, and one that was not
 * there (the print has just opened; a feature came in from the rim; a place between the features has room now) starts from
 * nothing and comes up over FADE_SEC. Nothing of the jets changes at a stroke.
 * A cut gives the places between the features other pairs of pants, and so other names, and leaves many of them where they are: those out on a funnel's flare, all but where the seams come to it elsewhere. Such a jet goes on as well. `cutFrom`: { piece, M }, the
 * piece of before and what carries a point of this one there.
 */
export function carryJets(prev, next, cutFrom = null) {
  if (!next || !next.jets) return next;
  const old = new Map();
  if (prev && prev.jets && prev.kind === next.kind) for (const j of prev.jets) old.set(j.name, j);
  for (const j of next.jets) {
    const o = old.get(j.name) ?? (cutFrom && old.size && isBetween(j) ? stoodAt(prev, cutFrom, j) : null);
    j.live = o ? (o.live === undefined ? 1 : o.live) : 0;
    j.wide = o ? (o.wide === undefined ? o.radius : o.wide) : j.radius;
  }
  const oldW = new Map();
  if (prev && prev.wells && prev.kind === next.kind) for (const w of prev.wells) oldW.set(w.name, w);
  for (const w of next.wells || []) { const o = oldW.get(w.name); w.live = o ? (o.live === undefined ? 1 : o.live) : 0; }
  if (prev && prev.tick) next.tick = prev.tick;
  return next;
}

/** The jet of before that stood where the jet j between the features stands now. */
function stoodAt(prev, { piece, M }, { q }) {
  const p = foldPoint(piece, apply(M, q)).q;
  return prev.jets.find((o) => isBetween(o) && [o, ...o.copies].some((c) => dist(c.q, p) < 0.02));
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
