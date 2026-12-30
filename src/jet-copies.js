// jet-copies.js — the jets under "Time + Color": the nozzles of the surface's own piece laid once in every copy of it that the
// fluid's piece holds, with the colour and the time each copy says.
//
// What a jet has. Each nozzle has a colour, a part of the period and a way that its round runs, { c, t, r }: its own, and the other images of it have what the assignment makes of them. As an assignment is put on every nozzle in the home
// copy of the surface's piece has the first colour and the first moment. From then on each keeps what it has, whatever becomes of the piece: a slider moves its walls past a nozzle, and a cut lays another one, round another point.
//
// So that is told where nothing moves, on the copy of its feature that is the feature's own (jet-anchors.js, homesOf), and goes along with the assignment from piece to piece, whichever print is up (`tc.each`, tc-kernel.js). A cut gives the
// surface other pairs of pants, and other own copies with them: what each nozzle had is then looked up where it stands (carriedLabel). Between the features (jet-between.js) it also gives it nozzles where there was none: such a one has what
// the nearest there had, for the copies are told by their colours. An address says it where a page that it opens would not have it so by itself (tcEachWord).
//
// Until Sun 27 Dec 2026 a nozzle's colour was taken over from the piece before, and that was all there was of it: it lasted while the Jets were up. After a cut in the Jets, the Scrolls and back 3 to 9 of the 12 jets of 3333 had another
// colour, and so had they by the page's own link.

import { det, mul } from './hyp.js';
import { tcColorOf, tcMoves, tcLocate, tcEachNow, tcMirrorBeside } from './tc-kernel.js';
import { apply3, gapOf, invIso, mod, mul3, valInv, valMul } from './tc-group.js';
import { tcInk } from './ink-palette.js';
import { euclidSymDist } from './jet-nozzles.js';
import { shapeOfKey } from './fluid-domain-key.js';
import { colorAtHome, copiesOn, sheetsOf } from './tc-inks.js';

/** How far the frame J is from where it is looked for, at F, its heading counted in: their places, and points `s` ahead of each. Of two that are as far the one to the left counts as the nearer, or of two that look the same way the one ahead. (`most`: more than that is no answer) */
function farFrom(kind, F, J, s, most) {
  const off = gapOf(kind, placeOf(F), placeOf(J));
  if (off > most) return Infinity;
  const c = kind === 'H' ? Math.cosh(s) : kind === 'S' ? Math.cos(s) : 1, sn = kind === 'H' ? Math.sinh(s) : kind === 'S' ? Math.sin(s) : s, ahead = (M) => [sn * M[0] + c * M[2], sn * M[3] + c * M[5], sn * M[6] + c * M[8]];
  const R = mul3(invIso(kind, F), J), turned = det(F) < 0 ? -1 : 1, side = Math.abs(R[3]) > 1e-3 ? turned * R[3] : Math.abs(R[2]) > 1e-3 ? R[2] : turned * R[5];
  return off + gapOf(kind, ahead(F), ahead(J)) + (side < 0 ? 1e-3 * s : 0);
}
const placeOf = (F) => [F[2], F[5], F[8]];

/** How far the place of J is from that of F. Of two that are as far, that counts as the nearer which comes first going round from F's heading. */
function besideOf(kind, F, J) {
  const R = mul3(invIso(kind, F), J), off = gapOf(kind, placeOf(F), placeOf(J));
  return off * (1 + 1e-4 * Math.atan2(R[5], R[2]));
}

/** So far from a nozzle, in the lengths of the surface, its place of before is looked for, and in so many copies at the most: a cut 9 long has thousands of them within that. And so far the nearest of any, for no place is farther from a jet (jet-between.js). */
const REACH = 4, COPIES = 1500, NEAR = 2;
/**
 * The frame Y on the last piece, in its home copy, and its images from copy to copy round there, each with the number of its copy's value: { F, vi }. As far from the piece's own point as the first, and `reach` more; and no farther than
 * use(), which may come down as they are gone through: from any place outside the piece a wall leads nearer to that point, so none that is within it is missed.
 */
function* imagesOf(old, Y, reach, use) {
  const { kind, walls, p0 } = old, { f, vi } = tcLocate(old, placeOf(Y)), offOf = (F) => gapOf(kind, placeOf(F), p0), first = { F: mul3(f, Y), vi, off: 0 }, most = offOf(first.F) + reach;
  const sig = (F) => [F[2], F[5], F[0], F[3]].map((x) => Math.round(x * 2000)).join(','), seen = new Set([sig(first.F)]), todo = [first];
  for (const at of todo) {
    if (at.off > use()) continue;
    yield at;
    for (const wall of walls) {
      const F = mul3(wall.gInv, at.F), off = offOf(F);
      if (todo.length >= COPIES || !(off < Math.min(most, use()))) continue;
      const k = sig(F);
      if (seen.has(k)) continue;
      seen.add(k);
      todo.push({ F, vi: old.mul[at.vi * old.N + wall.vi], off });
    }
  }
}
/**
 * What a nozzle had on the last piece of surface, for the piece that is that one after a Cut (tc.prev, tc-kernel.js): { c, t, r }, or null where that had no such nozzle.
 *
 * Its feature's frame (`on`, in the home copy) is laid over the last piece, and of all the images of that of the old nozzle round it there the nearest is taken, by its place and its heading. For a cut leaves a nozzle where it is on some features alone: that
 * frame goes by its pair of pants, and round a cone point it is turned by up to half of the way to the next one then, along a mirror or a handle it goes by up to half of its length. Just half is common, and then the side decides (farFrom). By the nozzle's own frame
 * it was its width that did, which another piece has otherwise: on o33 and 33333 it came to other colours when the cut had been made in the Scrolls.
 * A place between the features that the cut has made (`share`: how much of a nozzle it has) is no such nozzle: it has what the nearest of all there had, by its own place J0.
 */
function carriedLabel({ kind, scale, prev }, { id, share }, on, J0) {
  const old = prev?.tc, laid = old?.laid ?? [], own = laid.find(({ key }) => key === id), those = own ? [own] : share === undefined ? [] : laid.filter(({ blows }) => blows);
  if (!those.length) return null;
  // (these are no farther than `out` from the piece's point, and so an image that is farther than that and `least` is farther than `least` from each)
  const at = own ? 'on' : 'J', out = Math.max(...those.map((nz) => gapOf(kind, placeOf(nz[at]), old.p0)));
  let best = null, least = Infinity;
  for (const { F, vi } of imagesOf(old, mul3(prev.A, own ? on : J0), (own ? REACH : NEAR) * scale, () => out + 1.001 * least)) {
    for (const nz of those) {
      const far = own ? farFrom(kind, F, nz.on, 0.3 * scale, least) : besideOf(kind, F, nz.J);
      if (far < least) { least = far; best = { nz, vi }; }
    }
    if (least < 1e-3 * scale) break;                      // (it stands there: the cut has left its pair of pants)
  }
  return best && had(old, old.vals[best.vi], best.nz.its);
}

/** What a nozzle has in a copy of the value v, where it has { c, t, r } at home. (The copy's value after the nozzle's own: tc-group.js, valMul) */
const had = ({ m }, v, { c, t, r }) => ({ c: v.p[c % v.p.length], t: mod(v.t + (v.r ? -t : t), m), r: !!v.r !== !!r ? 1 : 0 });
/** The value that takes what the nozzle `nz` has on its feature's own copy over to the image of it in the home copy of the piece, which the symmetry f brings there from the copy `vi`. */
function homeward(tc, nz, vi) {
  const { vals, m } = tc, back = valInv(vals[vi], m);
  return nz.way ? valMul(back, vals[tcLocate(tc, apply3(nz.way, tc.p0)).vi], m) : null;
}

/**
 * What a nozzle has as an assignment is put on, in the home copy of the piece: the first colour and the first moment. But a jet that runs beside a mirror takes a colour that the mirror keeps, where there is one, so that the
 * jet and its image across the mirror are one plume of one colour.
 */
function firstOf(tc, nz, J0) {
  const mr = tc.n > 1 ? tcMirrorBeside(tc, [J0[2], J0[5], J0[8]]) : null;
  if (!mr || !(nz.kind === 'corner' || nz.kind === 'mirror' || mr.dist < 2 * nz.radius)) return { c: 0, t: 0, r: 0 };
  const p = tc.vals[mr.vi].p, kept = p[0] === 0 ? 0 : p.findIndex((x, c) => x === c);
  return { c: Math.max(0, kept), t: 0, r: 0 };
}
const alike = (a, b) => a.c === b.c && a.t === b.t && !a.r === !b.r;
/** And on its feature's own copy that, `first`; but for the half that the assignment before had as well. */
function sharing({ had: before }, key, first) {
  const x = before?.of.get(key);
  return x ? { c: before.color ? x.c : first.c, ...(before.time ? { t: x.t, r: x.r } : { t: first.t, r: first.r }) } : first;
}

// In an address what the jets have is a word (`each=`): the colours, a digit for each jet in the order of its feature, and the times, a digit to a part of the period, with an r before one whose round runs backwards: c0211_t0r1.
// Those that are left out at the end are 0, the first colour and the first moment.
/** That word, or '': a page that opens on this shape has it so by itself. */
export function tcEachWord() {
  const { each, on } = tcEachNow();
  if (!each.told.length || each.plain === shapeOfKey(on.base.key)) return each.word;
  const all = each.told.map((id) => each.of.get(id));
  return [['c', ({ c }) => c], ['t', ({ t, r }) => (r ? 'r' : '') + t.toString(12)]].map(([kind, of]) => kind + all.map(of).join('').replace(/(?<!r)0+$/, '')).filter((x) => x.length > 1).join('_') || 'c0';
}
/** And read back, for an assignment of n colours and m parts of the period: what the i-th jet has. */
function eachIn(word, { n, m }) {
  const [c, t] = ['c', 't'].map((kind) => word.split('_').find((x) => x[0] === kind)?.slice(1).match(/r?[0-9ab]/g) ?? []);
  return (i) => ({ c: Number(c[i] ?? 0) % n, t: parseInt((t[i] ?? '0').replace('r', ''), 12) % m, r: t[i]?.[0] === 'r' ? 1 : 0 });
}

/**
 * The place by which a nozzle of the hyperbolic plane is told to a copy: a hair ahead of the frame J, or to its left where it blows along a wall. For one that stands on a wall is in two copies at once, and it is of the one that it blows into. By its place alone it
 * was a matter of rounding, and of what the fluid's piece is made of: where a slider takes ff in three colors past a Length of 2.28 its copies give way to walls that carry the colors, and one ball in each funnel went from blue to green (seen Tue 29 Dec 2026).
 */
const HAIR = 2e-4;
export const placeAhead = (J) => [2, 5, 8].map((i) => J[i] + HAIR * (J[i - 2] + 0.3 * J[i - 1]));

/**
 * Each of the nozzles of the surface's own piece in the home copy: [{ nz, moves, its }], its place there the first of `moves`, `its` what it has. It is written down on the piece (`tc.laid`), for the piece after a Cut to look it up, and with
 * the assignment (`tc.each`), for every other. No jet is laid by this. `most`: so many of them will be, the first ones.
 */
export function tellNozzles(tc, nozzles, most = Infinity) {
  const { each } = tc, out = [], laid = [], said = each.word ? eachIn(each.word, tc) : null;
  let plain = true;
  each.word = '';
  for (const nz of nozzles) {
    const J = nz.J;
    if (!J.every(Number.isFinite)) continue;
    const at = tc.kind === 'H' ? placeAhead(J) : placeOf(J), { vi } = tcLocate(tc, at), moves = tcMoves(tc, at), J0 = mul(moves[0].M, J), on = mul(moves[0].M, nz.on), way = homeward(tc, nz, vi), to = (x) => (way ? had(tc, way, x) : x), from = (x) => (way ? had(tc, valInv(way, tc.m), x) : x);
    const key = nz.id, first = firstOf(tc, nz, J0);
    if (!each.of.has(key)) { const was = carriedLabel(tc, nz, on, J0); each.of.set(key, said ? said(out.length) : was ? from(was) : sharing(each, key, from(first))); }
    const its = to(each.of.get(key));
    // (what is not laid is not seen: a place that has no nozzle just now, or one more than there is room for)
    if (nz.share !== 0 && out.length < most) plain &&= alike(its, first);
    laid.push({ key, J: J0, on, its, blows: nz.share !== 0 });
    out.push({ nz, moves, its });
  }
  tc.laid = laid;
  each.told = laid.map(({ key }) => key);
  // (where a page that opens on this shape has them so by itself)
  if (!tc.clocks) each.plain = plain ? shapeOfKey(tc.base.key) : '';
  return out;
}

/**
 * The nozzles of the surface's own piece, each laid once in every copy of it ("Time + Color"): whole sets of copies
 * only, as many nozzles as the budget has room for. Each copy knows its value (`tcv`), the nozzle it is a copy of
 * (`src`), and the colour number and the part of the period its nozzle has at home (`tcc`, `tct`; `tcr`: its round
 * runs backwards there, which a nozzle that has stood in a copy that turned time round may do). `mid`: from the
 * frame of the surface's own piece to the frame of the fluid's, where that has one of its own (fluid-domain-kernel.js).
 */
export function tcNozzles(tc, nozzles, mid, budget) {
  const most = Math.max(1, Math.floor(budget / tc.N));
  return tellNozzles(tc, nozzles, most).slice(0, most).flatMap(({ nz, moves, its }, src) => moves.map((mv) => {
    const M = mid ? mul(mid, mv.M) : mv.M;
    return { ...nz, J: mul(M, nz.J), wells: (nz.wells || []).map((wl) => ({ ...wl, J: mul(M, wl.J) })), tcv: mv.vi, src, tcc: its.c, tct: its.t, tcr: its.r };
  }));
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
 * Where time by itself moves the colours (tc-store.js, `step`) that period has several beats, and a nozzle comes round with each. So `tph` is a part of a beat, and the whole
 * ones that the copy is behind besides are as many steps of its colour.
 */
function timeCopies(domain, list, colored) {
  const { tc } = domain, { m, beats = 1 } = tc;
  for (const o of list) {
    const v = tc.vals[o.tcv], sv = v.r ? -1 : 1, late = beats * mod(v.t + sv * (o.tct || 0), m), part = mod(late, m);
    o.tph = part / m;
    o.tback = !!v.r !== !!o.tcr;
    o.tfwd = !v.r;       // (its copy's own time runs forwards: where the others' jets catch, only such a copy's lay anything)
    if (colored) inkCopy(domain, o, (late - part) / m);
  }
}

/**
 * The colour number of the copy `o` and its ink. Where the colours are carried over the walls (tc-inks.js) both are what the piece has at home; and a well round which the copies have different ones (`round`: a cone point, a corner) is of none of them.
 * Where time moves the colours they are those of its first round, `late` whole beats behind, and `hues` has the inks of all of them in turn, one for each beat of the period (jet-packets.js says which round it is in).
 */
function inkCopy(domain, o, late) {
  const { tc, times, colorSym } = domain, { n, step = 0, beats = 1 } = tc, at = (c) => (times ? colorAtHome(domain, o.inkAt, c) : c), inkOf = (c) => (times ? colorSym.inks[at(c)] : tcInk(n, c)), c = mod(tcColorOf(tc, o.tcv, o.tcc) - step * late, n);
  o.tccNow = at(c);
  o.hue = inkOf(c);
  if (step) o.hues = Array.from({ length: beats }, (_, k) => inkOf(mod(c + k * step, n)));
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
  // (on sheets a cone point is one place of each of those that a turn about it leads through, and a site has all of these: a.copies)
  if (sheetsOf(domain)) return a.copies.some((c) => c.s === b.copies[0].s && gapOf(K, c.q, pb) < tol);
  return !!(pa && pb && gapOf(K, pa, pb) < tol);
}

const pulseOf = ({ tph, tback, tfwd, tcv, tccNow, hue, hues, ink, fi, tone, mixedTc }) =>
  ({ tph, tback: !!tback, tfwd: !!tfwd, tcv, tccNow, hue, ...(hues ? { hues } : null), ink, fi, tone, mixedTc });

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
  // (colours that no generator moves, nor time, are no colouring: the jets keep their features' own inks, as under a timing alone)
  const colored = tc.n > 1 && (!!tc.step || tc.vals.some((v) => v.p.some((x, c) => x !== c)));
  timeCopies(domain, [...jets, ...wells], colored);
  const sites = sharedSites(domain, wells, colored);
  if (tc.vals.some((v) => v.r)) forwardSites(sites);
  tc.jetPacketsPerStep = jets.length + sites.length;
  const copies = copiesOn(domain), coverage = { sources, copies, expected: sources * copies, placed: jets.length };
  return { kind, key, radius, jets, wells: sites, tc: { period: tc.period, n: tc.n, m: tc.m, step: tc.step || 0, beats: tc.beats || 1, N: tc.N, text: tc.text, coverage } };
}
