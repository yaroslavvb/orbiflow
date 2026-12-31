// tc-store.js — the colouring and the timing that are on ("Time + Color"), in one place.
//
// The fluid's domain (fluid-domain.js), the jets (jets.js), the page's dialog (tc-ui.js) and the address
// (page-address.js) all read this. An assignment belongs to one surface (its `sig`, tcSigOf) and one set of its
// generators (`set`: 0 the standard one, 1 a smaller one where there is one); on any other surface it is not looked at.
//
//   n        how many colours (1: no colouring)
//   generic  false: each generator shifts the colours round by its offset `col[i]` (a cyclic colouring);
//            true: each generator permutes them by `perms[i]` (perms[i][c] is what the colour c becomes)
//   m        into how many parts the period is cut (1: no timing)
//   time     each generator's offset in time, in m-th parts of the period
//   rev      which generators turn time round (1; 0 or nothing there: time runs on). Such a generator's part in time is
//            t ↦ −t + its offset, where another's is t ↦ t + its offset: the symmetries of a space-time crystal (Xu and
//            Wu, arXiv:1703.03388), of which a plain offset is the half that keeps time's direction. His ask, typed Sat
//            19 Dec 2026: "also support generic space-time crystal. It's not only that I have offsets, but I also can
//            do negation of time". While any generator turns time round the period is cut in two parts at the least.
//   step     by how many colours all of the picture is on a beat later (Coupled, the card's third tab; 0: time moves none). A beat is
//            what a period was until then (TC_PERIOD): the flow comes round with each, and each blow of a jet is of the next colour.
//            The period, after which the colours are back too, is as many beats as that takes (tcBeats), and `time` counts its parts:
//            with two colours half a period is a beat. His ask, spoken Mon 28 Dec 2026, 18:27: "the third tab, which allows me to do
//            [coupled] specifications. For instance, an example could be: advancing by half a period, also rotates the colors. Restrict
//            attention to cyclic color permutations only". Ask tcStep and never the field: it says 0 where the step cannot hold

import { gcd, mod, permId, permIsId, permShift, valIsId } from './tc-group.js';

/** An assignment of nothing. */
export const tcFresh = () => ({ sig: '', set: 0, n: 1, generic: false, col: [], perms: [], step: 0, m: 1, time: [], rev: [] });
let state = tcFresh(), uid = 1;
const listeners = new Set();

/** The assignment that is on (do not change it in place: tcSet). */
export const tcGet = () => state;
/**
 * Which assignment is on, as a number: every change that someone made (tcSet) is a new one. The same assignment said
 * in other generators (tcRewrite: the surface was reshaped, and its generators are other ones) keeps its number.
 */
export const tcUid = () => uid;
/** What ends the key of a piece that lies about another middle than the surface's own (fluid-domain.js, pieceAbout). */
export const ABOUT = '@';
/** The key of a piece of surface with that number and that mark left out (fluid-domain-key.js, tcKeySuffix): the surface and its shape alone. */
export const shapeOfKey = (key) => String(key).replace(/#tc\d+/, '').replace(/@$/, '');
const tidyCounts = () => {
  state.n = Math.max(1, Math.min(8, Math.round(state.n) || 1));
  state.m = Math.max(1, Math.min(12, Math.round(state.m) || 1));
  if (!Array.isArray(state.rev)) state.rev = [];
  if (state.rev.some(Boolean)) state.m = Math.max(2, state.m);
  state.step = mod(Math.round(state.step) || 0, state.n);
};
/** Change it: the fields given replace the old ones. */
export function tcSet(patch) {
  state = { ...state, ...patch };
  tidyCounts();
  uid++;
  for (const f of listeners) { try { f(state, { rewrite: false }); } catch { /* a listener's own trouble */ } }
  return state;
}
/**
 * The same assignment, said anew: the surface's generators have changed under it (a slider reshaped the surface), and
 * the offsets are given for the new ones. Nothing of the picture changes; the listeners are told a moment later
 * (this is called while the fluid's piece of surface is being built), with `rewrite: true`.
 */
export function tcRewrite(patch) {
  state = { ...state, ...patch };
  tidyCounts();
  const at = state;
  Promise.resolve().then(() => { if (state !== at) return; for (const f of listeners) { try { f(state, { rewrite: true }); } catch { /* a listener's own trouble */ } } });
  return state;
}
/** Nothing on. */
export const tcClear = () => tcSet(tcFresh());

// (an assignment is the Jets' own: while the page draws another print, the fluid's domain is the surface's as it was.
// The page says which print is up; where nothing was said, as in a test, an assignment is always looked at.)
let liveTest = null;
export const tcSetLiveTest = (f) => { liveTest = typeof f === 'function' ? f : null; };
export const tcLive = () => !liveTest || !!liveTest();
/** Be told of every change; gives back a function that stops it. */
export function tcListen(f) { listeners.add(f); return () => listeners.delete(f); }

const revOf = (a) => (Array.isArray(a.rev) ? a.rev : []);
/** Whether some generator of the assignment turns time round. */
export const tcTurns = (a = state) => revOf(a).some(Boolean);

/** Can time move n colours on by `step` where a generator turns time round (`turned`)? There it moves them back, so such a step has to be its own way back. */
export const stepHolds = (n, step, turned) => !step || !turned || (2 * step) % n === 0;
/** By how many colours all of the picture is on a beat later: 0 too where what else is on leaves no room for a step, permutations of the colours or a reversal (stepHolds). */
export function tcStep(a = state) {
  const step = a.n > 1 && !a.generic ? mod(a.step || 0, a.n) : 0;
  return stepHolds(a.n, step, tcTurns(a)) ? step : 0;
}
/** How many beats the period has: as many as it takes until every colour is back. */
export function tcBeats(a = state) { const step = tcStep(a); return step ? a.n / gcd(a.n, step) : 1; }

/**
 * What each generator does, as { p, t }: a permutation of the n colours and an offset in Z/m; and `r: 1` where it turns
 * time round (tc-group.js, the values). `k`: how many generators.
 */
export function tcImages(a = state, k = Math.max(a.col.length, a.time.length, a.perms.length, revOf(a).length)) {
  const n = a.n, m = a.m, rev = revOf(a), out = [];
  for (let i = 0; i < k; i++) {
    let p;
    if (a.generic && Array.isArray(a.perms[i]) && a.perms[i].length === n) p = a.perms[i].slice();
    else p = permShift(n, mod(a.col[i] || 0, n));
    const t = mod(a.time[i] || 0, m);
    out.push(rev[i] ? { p, t, r: 1 } : { p, t });
  }
  return out;
}

/** Whether the assignment changes nothing: every generator keeps every colour and costs no time, and time moves no colour. */
export function tcIsPlain(a = state) {
  if (tcStep(a)) return false;
  if (a.n <= 1 && a.m <= 1 && !tcTurns(a)) return true;
  return tcImages(a).every(valIsId);
}

/**
 * The assignment as the pictures take it: a half that changes nothing is off (its count 1). The card gives both of its
 * counts to every assignment it puts on, the one on show in the other half too (halves of the period, as it opens),
 * with no offset chosen there; an address leaves that half out. They are one assignment, so what asks a count "is there
 * a colouring", "is there a timing" has to be told the same for both. His note of Sat 12 Dec 2026, 21:40, of one colour
 * put on × with the card: "I'm just seeing one swipe going after another. but I ... didn't introduce any time symmetry".
 * The store itself keeps both counts: they are what the card shows.
 */
export function tcEffective(a = state) {
  const im = tcImages(a), step = tcStep(a), colored = step > 0 || (a.n > 1 && im.some((v) => !permIsId(v.p)));
  // (a generator that turns time round is a timing, whatever the offsets: the period is then cut in two at the least,
  //  so that "is there a timing" stays one question, `m > 1`)
  const turned = im.some((v) => v.r), timed = turned || (a.m > 1 && im.some((v) => v.t !== 0)), holds = (a.step || 0) === step;
  if (holds && (colored || a.n <= 1) && (timed ? a.m > 1 : a.m <= 1)) return a;
  return {
    ...a, ...(holds ? null : { step }), ...(colored ? null : { n: 1, generic: false, col: a.col.map(() => 0), perms: [] }),
    ...(timed ? (a.m > 1 ? null : { m: 2, time: a.time.map(() => 0) }) : { m: 1, time: a.time.map(() => 0) }),
  };
}

/**
 * The assignment as a short text, for keys and for the address: "" if nothing is on. A half that changes nothing
 * (colours that no generator moves, a period that no generator shifts or turns round) is left out. A generator that
 * turns time round has an r before its offset: "t4.1.r2.0" is quarters of the period, the second generator t ↦ −t + 2/4.
 * A step is said behind the set of the generators, "g0.1_c2" of two colours, and the count of the colours then always. (A page of before
 * reads the set and leaves the rest of that part out, and Orbiflow Mini says of any set that it is only in the full Orbiflow.)
 * (Letters, digits, dots and underscores alone: the address and the collector's record of a trace take no others.)
 */
export function tcText(a = state) {
  if (tcIsPlain(a)) return '';
  const im = tcImages(a), k = im.length, step = tcStep(a);
  const parts = [];
  if (a.set || step) parts.push(`g${a.set || 0}${step ? '.' + step : ''}`);
  if (a.n > 1 && im.some((v) => !permIsId(v.p))) {
    if (a.generic) parts.push('p' + a.n + '.' + Array.from({ length: k }, (_, i) => (Array.isArray(a.perms[i]) && a.perms[i].length === a.n ? a.perms[i] : permId(a.n)).join('')).join('.'));
    else parts.push('c' + a.n + '.' + Array.from({ length: k }, (_, i) => mod(a.col[i] || 0, a.n)).join('.'));
  } else if (step) parts.push('c' + a.n);
  if (im.some((v) => v.t || v.r)) { const m = Math.max(2, a.m); parts.push('t' + m + '.' + im.map((v) => (v.r ? 'r' : '') + v.t).join('.')); }
  return parts.join('_');
}

/** Read tcText back: the fields of an assignment (without `sig`), or null if the text is not one. */
export function tcParse(text) {
  if (typeof text !== 'string' || !text) return null;
  const out = { set: 0, n: 1, generic: false, col: [], perms: [], step: 0, m: 1, time: [], rev: [] };
  for (const part of text.split('_')) {
    const kind = part[0], rest = part.slice(1).split('.');
    if (kind === 'g') { out.set = Math.max(0, Math.min(3, parseInt(rest[0], 10) || 0)); out.step = Math.max(0, parseInt(rest[1], 10) || 0); continue; }
    const size = parseInt(rest[0], 10);
    if (!(size >= 2 && size <= 12)) return null;
    const vals = rest.slice(1);
    if (kind === 'c') { if (size > 8) return null; out.n = size; out.generic = false; out.col = vals.map((v) => mod(parseInt(v, 10) || 0, size)); }
    else if (kind === 'p') {
      if (size > 8) return null;
      out.n = size; out.generic = true;
      out.perms = vals.map((v) => v.split('').map((ch) => parseInt(ch, 10)));
      if (!out.perms.every((p) => p.length === size && permIsId(p.slice().sort((x, y) => x - y)))) return null;
    } else if (kind === 't') {
      out.m = size;
      out.rev = vals.map((v) => (v[0] === 'r' ? 1 : 0));
      out.time = vals.map((v) => mod(parseInt(v[0] === 'r' ? v.slice(1) : v, 10) || 0, size));
      if (!out.rev.some(Boolean)) out.rev = [];
    } else return null;
  }
  out.step = tcStep(out);
  return out;
}

/** A beat: the period of the jets while a timing or a colouring is on (seconds). Every part of it is a whole number of sixtieths. The period of all of the picture is tcBeats of them. */
export const TC_PERIOD = 6;

// ---------------------------------------------------------------------------------------------------------------
// what the fluid's domain says back (for the dialog)

let info = { sig: '', problem: '', index: 1, gens: 0 };
/** The last thing the domain's builder had to say about the assignment: { sig, problem, index, gens }. */
export const tcInfo = () => info;
export const tcSetInfo = (i) => { info = { ...info, ...i }; };
