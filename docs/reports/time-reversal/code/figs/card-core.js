// card-core.js — the Time tab of Orbiflow's "Time + Color" card, without a page: what it offers, what a press does,
// and what its line says, worked out from code/groups.json (made from the app's own src/ by code/groups.mjs) and
// code/law.js (the app's time law, copied word for word). The figure card.js draws this; code/groups.mjs drives the
// app's own card (src/tc-ui.js) beside it, press for press, and code/check.mjs runs checkCard below.
//
// Each step follows src/tc-ui.js at 8c6b1a60 (line numbers there):
//   look()          the rows, the turnings that are on, the count on show                       310-337
//   panelHtml()     Period ÷ chips (grey where no generator has an offset), a switch and the
//                   offset chips for each generator, with their titles                          402-457
//   setTurn()       a switch: the nearest turning with that generator flipped (offsetsWith in
//                   halves, on the plain rows), then putTurns                                   679-683
//   putTurns()      the twisted rows of that turning; the offsets nearest the old ones that
//                   fit (offsetsNear); the line names who followed and how many delays moved     666-677
//   setOffset()     an offset chip: offsetsWith on the twisted rows                              621-634
//   setCount()      a Period ÷ chip: retimeOffsets, refused where the delays do not fit          609-620
//   clearHalf()     Clear: no offsets, no reversal                                               636-640
//   the line        a grey control's title, or what a press said, for WHY_MS = 2600 ms           563, 709-718, 783-790
// A generator's relations are the words of groups.json; their rows under a turning are twistSums of the words. groups.mjs
// proves by brute force that these rows let through exactly the offsets the app's own rows (tcRows) do, for every
// turning the app lists and every Period ÷ of the card, so every press below lands where the app's lands.
// Pure: no DOM. Importable from Node.

import { mod, gcd, twistSums, offsetsFit, offsetsWith, offsetsOpen, offsetsNear, turningsOf, latticeAdd, valMul, valInv, valKey, permId } from '../law.js';

export const TIME_PARTS = [2, 3, 4, 5, 6, 8, 12];
export const PART_WORDS = { 2: 'halves', 3: 'thirds', 4: 'quarters', 5: 'fifths', 6: 'sixths', 8: 'eighths', 12: 'twelfths' };
export const partWord = (x) => PART_WORDS[x] || x + 'ths';
/** How long the card's line says what a press said (src/tc-ui.js:38). */
export const WHY_MS = 2600;
/** The most kinds of copy the Clocks take (src/tc-kernel.js:47). */
export const CLOCK_MAX_INDEX = 192;
/** The period while a timing is on, in seconds (src/tc-store.js:161). */
export const TC_PERIOD = 6;
const FRACS = { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/5': '⅕', '2/5': '⅖', '3/5': '⅗', '4/5': '⅘', '1/6': '⅙', '5/6': '⅚', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞' };
const pad = (arr, k) => Array.from({ length: k }, (_, i) => (arr && arr[i]) || 0);

/** v parts of m, as the card writes an offset: "0", "⅓", "5/12" (src/tc-ui.js:45-49). */
export function fracText(v, m) {
  if (!v) return '0';
  const g = gcd(v, m), key = v / g + '/' + m / g;
  return FRACS[key] || key;
}

/** A half cycle stays a half cycle when the count changes (src/tc-offset-solve.js:7-10). */
export function retimeOffsets(values, from, to) {
  const scaled = values.map((v) => mod(v, from) * to / from);
  return scaled.every(Number.isInteger) ? scaled : null;
}

/** Whether some generator can have an offset other than 0 in n parts (src/tc-group.js:358-361). */
export function countOpen(rows, k, n) {
  for (let i = 0; i < k; i++) if (offsetsOpen(rows, k, n, i).length > 1) return true;
  return false;
}

/** The counts the card offers, and the one it opens on (src/tc-ui.js:139-145, the time half). */
export function openingOf(rows, k) {
  const open = (x) => countOpen(rows, k, x), first = (list) => list.find(open) || 0;
  let parts = TIME_PARTS;
  if (!first(parts)) { const other = first([7, 9, 10, 11]); parts = other ? TIME_PARTS.concat([other]).sort((x, y) => x - y) : []; }
  return { parts, part: first(parts) };
}

/** A word in letters, a repeat written as a power: (c a)⁴ (src/tc-group.js:508-523). */
export function wordText(word, names = 'abcdefghijklmnopqrstuvwxyz') {
  if (!word.length) return 'e';
  const letter = ([g, s]) => names[g] + (s < 0 ? '⁻¹' : '');
  const sup = (k) => String(k).split('').map((ch) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+ch]).join('');
  const L = word.length;
  for (let per = 1; per <= L / 2; per++) {
    if (L % per) continue;
    let rep = true;
    for (let i = per; rep && i < L; i++) if (word[i][0] !== word[i - per][0] || word[i][1] !== word[i - per][1]) rep = false;
    if (rep) {
      const base = word.slice(0, per).map(letter).join(' ');
      return (per > 1 ? '(' + base + ')' : base) + sup(L / per);
    }
  }
  return word.map(letter).join(' ');
}

/** Every value the generators' values give by products, the identity first; null past `cap` (src/tc-group.js:919-932). */
export function imageOf(images, m = 1, cap = 96) {
  const n = images.length ? images[0].p.length : 1, id = { p: permId(n), t: 0 };
  const list = [id], seen = new Map([[valKey(id), 0]]);
  for (let h = 0; h < list.length; h++) {
    for (const g of images) {
      const v = valMul(list[h], g, m), key = valKey(v);
      if (seen.has(key)) continue;
      if (list.length >= cap) return null;
      seen.set(key, list.length);
      list.push(v);
    }
  }
  return { list, index: seen };
}

// ---------------------------------------------------------------------------------------------------------------
// a surface, from its entry in groups.json

/**
 * One surface of groups.json, made ready for the card: its generators, the rows of its relations (plain: how many
 * times each relation takes each generator; twisted: twistSums under a turning), which switches can ever be on, and
 * the counts on offer.
 */
export function surfaceOf(entry) {
  const k = entry.k, words = entry.relations.map((r) => r.word);
  const plain = words.map((w) => twistSums(w, null, k).c);
  const memo = new Map();
  const trows = (rev) => {
    const key = rev.map((x) => (x ? 1 : 0)).join('');
    if (!memo.has(key)) memo.set(key, rev.some(Boolean) ? words.map((w) => twistSums(w, rev.map((x) => (x ? -1 : 1)), k).c) : plain);
    return memo.get(key);
  };
  return {
    entry, sig: entry.sig, label: entry.label, k, gens: entry.gens, words, plain, trows,
    names: entry.gens.map((g) => g.name), letters: entry.gens.map((g) => g.letter),
    canTurn: entry.gens.map((_, i) => offsetsOpen(plain, k, 2, i).length > 1),
    opening: openingOf(plain, k),
    turnings: turningsOf(plain, k).list.map((r) => r.join('')),
  };
}

/** Nothing on: the card as it opens on a surface with no assignment (src/tc-store.js:19, the time half). */
export const fresh = () => ({ m: 1, time: [], rev: [] });

/** Some generators by name, for the card's line: "a", "a and b", "a, b and c" (src/tc-ui.js:659). */
const namesOfGens = (S, ids) => { const who = ids.map((i) => S.names[i]); return who.length > 1 ? who.slice(0, -1).join(', ') + ' and ' + who[who.length - 1] : who[0]; };

/** The turnings that are on, the rows they make, and the count on show (src/tc-ui.js:329-336). */
function lookOf(S, a) {
  const rev = pad(a.rev, S.k).map((x) => (x ? 1 : 0));
  const trows = rev.some(Boolean) ? S.trows(rev) : S.plain;
  const m = a.m > 1 ? a.m : S.opening.part || TIME_PARTS[0];
  return { rev, trows, m };
}

/**
 * What the Time tab shows for the assignment `a` ({ m, time, rev }), `whyNot` being what the line says for the moment
 * ('' for nothing): the Period ÷ chips, each generator's switch and offset chips with their titles, the line, and
 * whether Clear can be pressed.
 */
export function viewOf(S, a, whyNot = '') {
  const { rev, trows, m } = lookOf(S, a), k = S.k, turned = rev.some(Boolean);
  const hasTime = (x) => countOpen(trows, k, x);
  const parts0 = S.opening.parts.length ? S.opening.parts : TIME_PARTS;
  const list = parts0.includes(m) ? parts0 : parts0.concat([m]).sort((x, y) => x - y);
  const periods = list.map((x) => {
    const why = x !== m && !hasTime(x) ? (turned ? `No offsets in ${partWord(x)} of the period under this reversal` : `No offsets in ${partWord(x)} of the period on this surface`) : '';
    return { x, text: String(x), checked: x === m, gray: !!why, title: why || `Offsets in ${partWord(x)} of the period` };
  });
  const gens = S.gens.map((g, i) => {
    const name = S.names[i], open = offsetsOpen(trows, k, m, i), cur = a.m === m ? (a.time[i] || 0) % m : 0, back = !!rev[i];
    const why = !back && !S.canTurn[i] ? `No time reversal for ${name} on this surface` : '';
    const say = (x) => (back ? (x ? `${name}: backwards, ${fracText(x, m)} of a period later` : `${name}: backwards`) : (x ? `${name}: ${fracText(x, m)} of a period later` : `${name}: at the same time`));
    return {
      i, letter: S.letters[i], name, what: g.what, back, cur,
      sw: { checked: back, gray: !!why, title: why || `${name}: time runs ${back ? 'backwards' : 'forwards'}`, aria: `Time reversal of ${name}` },
      offsets: open.map((v) => ({ v, text: fracText(v, m), checked: v === cur, title: say(v) })),
      lone: open.length < 2,
    };
  });
  const plainTime = !a.time.some((x) => x % a.m) && !rev.some(Boolean);
  let note = '';
  if (!S.opening.part && plainTime) note = 'No offsets here';
  else if (whyNot) note = whyNot + '.';
  else if (plainTime) note = hasTime(m) ? '' : `No offsets in ${partWord(m)} of the period on this surface.`;
  return { m, rev, pat: rev.join(''), trows, turned, periods, gens, note, plainTime, clearOff: plainTime, address: addressOf(a), copies: copiesOf(a) };
}

/** Put an assignment on: the fields given replace the old ones, with the store's limits (src/tc-ui.js:340-357; src/tc-store.js:30-43). */
function put(S, a, v, patch) {
  const next = { m: v.m, time: a.time, rev: a.rev, ...patch };
  next.time = pad(next.time, S.k);
  next.rev = pad(next.rev, S.k).map((x) => (x ? 1 : 0));
  if (!next.rev.some(Boolean)) next.rev = [];
  next.m = Math.max(1, Math.min(12, Math.round(next.m) || 1));
  if (next.rev.some(Boolean)) next.m = Math.max(2, next.m);
  return next;
}

/** New turnings: the offsets nearest the old ones that fit them, and what the line says (src/tc-ui.js:666-677). */
function putTurns(S, a, v, rev, by) {
  const k = S.k, m = v.m;
  const cur = a.m === m ? pad(a.time, k).map((x) => mod(x, m)) : new Array(k).fill(0);
  const any = rev.some(Boolean), rows = any ? S.trows(rev) : S.plain;
  const time = offsetsNear(rows, cur, m) || new Array(k).fill(0);
  const said = [], with1 = by >= 0 ? rev.flatMap((x, j) => (j !== by && x !== v.rev[j] ? [j] : [])) : [];
  if (with1.length) said.push(`${namesOfGens(S, with1)} ${with1.length > 1 ? 'follow' : 'follows'}, to fit the group`);
  const moved = time.filter((x, j) => x !== cur[j]).length;
  if (moved) said.push(moved === 1 ? 'One delay changed to fit the symmetry' : `${moved} delays changed to fit the symmetry`);
  return { a: put(S, a, v, { m, time, rev: any ? rev.slice() : [] }), said: said.join('. '), followers: with1, moved };
}

/**
 * A press on the card. `act`: { kind: 'dir', gen } a generator's switch; { kind: 'time', gen, val } an offset chip;
 * { kind: 'm', val } a Period ÷ chip; { kind: 'none' } Clear. Returns { a, said, gray }: the new assignment, and what
 * the line says now ('' clears it; null: nothing happened at all, as for a disabled key, which a browser does not
 * press, so the line stays as it was); `gray`: the press was on a grey control and only said why.
 */
export function press(S, a, act, whyNot = '') {
  const v = viewOf(S, a, whyNot), k = S.k;
  if (act.kind === 'dir') {
    const g = v.gens[act.gen];
    if (g.sw.gray) return { a, said: g.sw.title, gray: true };
    const next = offsetsWith(S.plain, v.rev, 2, act.gen, v.rev[act.gen] ? 0 : 1);
    if (!next) return { a, said: `No time reversal for ${S.names[act.gen]} on this surface` };
    return putTurns(S, a, v, next, act.gen);
  }
  if (act.kind === 'time') {
    const g = v.gens[act.gen];
    if (g.lone || !g.offsets.some((o) => o.v === act.val)) return { a, said: null };
    const cur = a.m === v.m ? pad(a.time, k) : new Array(k).fill(0);
    const next = offsetsWith(v.trows, cur, v.m, act.gen, act.val);
    if (!next) return { a, said: 'No solution found for this offset' };
    let said = '';
    if (cur.some((x, j) => x && j !== act.gen && x !== next[j])) {
      const changed = next.flatMap((x, j) => (j !== act.gen && x !== cur[j] ? [j] : []));
      said = changed.length === 1 ? 'One other delay changed to fit the symmetry' : `${changed.length} other delays changed to fit the symmetry`;
    }
    return { a: put(S, a, v, { m: v.m, time: next }), said };
  }
  if (act.kind === 'm') {
    const p = v.periods.find((x) => x.x === act.val);
    if (!p) return { a, said: null };
    if (p.gray) return { a, said: p.title, gray: true };
    const time = retimeOffsets(pad(a.time, k), a.m, act.val);
    if (!time || !offsetsFit(v.trows, time, act.val)) return { a, said: `No solution with these delays in ${act.val} parts. Clear Time first to start over` };
    return { a: put(S, a, v, { m: act.val, time }), said: '' };
  }
  if (act.kind === 'none') {
    if (v.clearOff) return { a, said: null };
    return { a: put(S, a, v, { time: new Array(k).fill(0), rev: [] }), said: '' };
  }
  return { a, said: null };
}

/** The address of the assignment, as tcText writes it for a timing alone: '' when nothing is on (src/tc-store.js:89-132). */
export function addressOf(a) {
  const k = Math.max(a.time.length, (a.rev || []).length), rev = a.rev || [];
  const im = Array.from({ length: k }, (_, i) => ({ t: mod(a.time[i] || 0, a.m), r: !!rev[i] }));
  if ((a.m <= 1 && !rev.some(Boolean)) || im.every((x) => x.t === 0 && !x.r)) return '';
  return 't' + Math.max(2, a.m) + '.' + im.map((x) => (x.r ? 'r' : '') + x.t).join('.');
}

/** A value as the address writes it: 'r1' turns time round and is offset by 1 part, '3' keeps time and is offset by 3. */
export const valueText = (v) => (v.r ? 'r' : '') + v.t;

/** The kinds of copy the assignment makes, and how many of them run backwards: the values the generators' values give (imageOf, as planOf counts them, src/tc-kernel.js:866-872). */
export function copiesOf(a) {
  if (!addressOf(a)) return { N: 1, back: 0, vals: [{ p: [0], t: 0 }], plain: true };
  const k = Math.max(a.time.length, (a.rev || []).length), rev = a.rev || [];
  const images = Array.from({ length: k }, (_, i) => (rev[i] ? { p: [0], t: mod(a.time[i] || 0, a.m), r: 1 } : { p: [0], t: mod(a.time[i] || 0, a.m) }));
  const Q = imageOf(images, a.m, CLOCK_MAX_INDEX);
  if (!Q) return { N: null, back: null, vals: [], plain: false };
  return { N: Q.list.length, back: Q.list.filter((x) => x.r).length, vals: Q.list, plain: false };
}

// ---------------------------------------------------------------------------------------------------------------
// the equations, and a relation walked letter by letter

/**
 * Each relation as the two equations it gives: in halves, which generators may turn time (the plain row mod 2), and
 * in m parts, which offsets fit under the turning that is on (the twisted row). For each: the coefficients, whether it
 * asks anything at that count, and what the offsets that are on give.
 */
export function equationsOf(S, a) {
  const { rev, m } = lookOf(S, a), k = S.k, signs = rev.map((x) => (x ? -1 : 1));
  const tau = a.m === m ? pad(a.time, k).map((x) => mod(x, m)) : new Array(k).fill(0);
  return S.words.map((w, wi) => {
    const plain = S.plain[wi], twisted = twistSums(w, signs, k).c;
    const p2 = plain.map((x) => mod(x, 2));
    return {
      word: w, text: wordText(w),
      halves: { c: p2, free: p2.every((x) => !x), now: mod(p2.reduce((s, x, i) => s + x * rev[i], 0), 2) },
      parts: { c: twisted, free: twisted.every((x) => !mod(x, m)), now: mod(twisted.reduce((s, x, i) => s + x * tau[i], 0), m), m },
    };
  });
}

/**
 * A relation walked letter by letter under the turnings `rev` and the offsets `tau` in m parts (twistSums, step by step,
 * src/tc-group.js:268-276): before each letter, which way time runs (+1 forwards, −1 backwards); what the letter adds
 * (+1 or −1 times its own offset); the numbers c so far; and the value of the word so far, multiplied out with valMul,
 * whose offset is always c · τ (mod m).
 */
export function traceOf(word, rev, tau, m) {
  const k = rev.length, signs = rev.map((x) => (x ? -1 : 1)), c = new Array(k).fill(0);
  const img = rev.map((x, i) => (x ? { p: [0], t: mod(tau[i] || 0, m), r: 1 } : { p: [0], t: mod(tau[i] || 0, m) }));
  let sg = 1, val = { p: [0], t: 0 };
  const steps = [];
  for (const [g, e] of word) {
    const s = signs[g] < 0 ? -1 : 1, before = sg;
    let term;
    if (e > 0) { term = sg; c[g] += sg; sg *= s; } else { sg *= s; term = -sg; c[g] -= sg; }
    val = valMul(val, e > 0 ? img[g] : valInv(img[g], m), m);
    const sum = mod(c.reduce((acc, x, i) => acc + x * (tau[i] || 0), 0), m);
    steps.push({ g, e, before, after: sg, term, c: c.slice(), sum, t: val.t, r: !!val.r });
  }
  return { steps, c: c.slice(), sign: sg, sum: steps.length ? steps[steps.length - 1].sum : 0 };
}

/** The rows of a lattice in echelon form (latticeAdd), as the app keeps them: for showing them beside the code's own. */
export function echelonOf(rows, k) {
  const basis = [];
  for (const r of rows) if (r.some((x) => x)) latticeAdd(basis, r);
  return basis.map((b) => b.v.slice(0, k));
}

// ---------------------------------------------------------------------------------------------------------------
// the check: the page's worked presses, pressed here

/**
 * The card's presses worked through with the app's own functions (the page's section "The method"), pressed on
 * this card. `groups`: the parsed code/groups.json.
 * Returns { ok, results: [{ what, want, got, ok }] }. code/check.mjs runs it; code/groups.mjs runs it too, and runs the
 * same presses on the app's own card.
 */
export const WORKED = [
  { what: '∗642 from empty at ÷4: switch of ∗6–∗4', sig: '*642', from: { m: 4 }, act: { kind: 'dir', gen: 0 }, want: 't4.r0.0.0', line: '' },
  { what: '∗642: then ¼ on ∗6–∗4', sig: '*642', from: 't4.r0.0.0', act: { kind: 'time', gen: 0, val: 1 }, want: 't4.r1.0.0', line: '' },
  { what: '∗642: then the switch of ∗4–∗2', sig: '*642', from: 't4.r1.0.0', act: { kind: 'dir', gen: 2 }, want: 't4.r1.0.r0', line: '' },
  { what: '∗642: then ½ on ∗4–∗2', sig: '*642', from: 't4.r1.0.r0', act: { kind: 'time', gen: 2, val: 2 }, want: 't4.r1.0.r2', line: '', copies: [8, 4] },
  { what: '∗642 from t4.r1.0.r2: switch of ∗6–∗2', sig: '*642', from: 't4.r1.0.r2', act: { kind: 'dir', gen: 1 }, want: 't4.r0.r0.r2', line: 'One delay changed to fit the symmetry.' },
  { what: '∗642 from t4.r1.0.r2: switch of ∗6–∗4 back', sig: '*642', from: 't4.r1.0.r2', act: { kind: 'dir', gen: 0 }, want: 't4.0.0.r2', line: 'One delay changed to fit the symmetry.' },
  { what: '∗642 from t4.r1.0.r2: Period ÷ 8', sig: '*642', from: 't4.r1.0.r2', act: { kind: 'm', val: 8 }, want: 't8.r2.0.r4', line: '' },
  { what: '∗642 from t4.r1.0.r2: Period ÷ 12', sig: '*642', from: 't4.r1.0.r2', act: { kind: 'm', val: 12 }, want: 't12.r3.0.r6', line: '' },
  { what: '∗642 from t4.r1.0.r2: Period ÷ 3 refused', sig: '*642', from: 't4.r1.0.r2', act: { kind: 'm', val: 3 }, want: 't4.r1.0.r2', line: 'No solution with these delays in 3 parts. Clear Time first to start over.' },
  { what: '∗642 from t4.r1.0.r2: Period ÷ 2 refused', sig: '*642', from: 't4.r1.0.r2', act: { kind: 'm', val: 2 }, want: 't4.r1.0.r2', line: 'No solution with these delays in 2 parts. Clear Time first to start over.' },
  { what: '∗642 from t4.r1.0.r2: Period ÷ 5 refused', sig: '*642', from: 't4.r1.0.r2', act: { kind: 'm', val: 5 }, want: 't4.r1.0.r2', line: 'No solution with these delays in 5 parts. Clear Time first to start over.' },
  { what: '∗642 from t4.r1.0.r2: Period ÷ 6 refused', sig: '*642', from: 't4.r1.0.r2', act: { kind: 'm', val: 6 }, want: 't4.r1.0.r2', line: 'No solution with these delays in 6 parts. Clear Time first to start over.' },
  { what: '∗442 at t4.r1.0.r2: 8 kinds of copy, 4 backwards', sig: '*442', from: 't4.r1.0.r2', act: null, want: 't4.r1.0.r2', line: '', copies: [8, 4] },
  { what: '∗333 at ÷2: one switch turns all three', sig: '*333', from: { m: 2 }, act: { kind: 'dir', gen: 0 }, want: 't2.r0.r0.r0', line: '∗3₂–∗3₃ and ∗3₁–∗3₃ follow, to fit the group.' },
  { what: '∗333: then ÷3', sig: '*333', from: 't2.r0.r0.r0', act: { kind: 'm', val: 3 }, want: 't3.r0.r0.r0', line: '' },
  { what: '∗333: then ⅓ on ∗3₁–∗3₂', sig: '*333', from: 't3.r0.r0.r0', act: { kind: 'time', gen: 0, val: 1 }, want: 't3.r1.r0.r0', line: '' },
  { what: '∗333: then ⅔ on ∗3₂–∗3₃', sig: '*333', from: 't3.r1.r0.r0', act: { kind: 'time', gen: 1, val: 2 }, want: 't3.r1.r2.r0', line: '', copies: [6, 3] },
  { what: '∗333 from t3.r1.r2.r0: switch of ∗3₂–∗3₃ turns all three forwards', sig: '*333', from: 't3.r1.r2.r0', act: { kind: 'dir', gen: 1 }, want: '', line: '∗3₁–∗3₂ and ∗3₁–∗3₃ follow, to fit the group. 2 delays changed to fit the symmetry.' },
  { what: '∗642 with nothing on at ÷4: ÷3 is grey', sig: '*642', from: { m: 4 }, act: { kind: 'm', val: 3 }, want: '', line: 'No offsets in thirds of the period on this surface.' },
  { what: '333: the switch of Q3 is grey', sig: '333', from: { m: 3 }, act: { kind: 'dir', gen: 0 }, want: '', line: 'No time reversal for Q3 on this surface.' },
];

/**
 * Presses that show what the card does on each surface, made one at a time from a card with nothing on, by the key under
 * the figure's card. Only the keys are named here: what each press does, and what the line says, the card works out.
 * code/groups.mjs makes the same presses on the app's own card (check 7) and prints where each lands.
 */
export const EXAMPLES = {
  '*642': [{ kind: 'm', val: 4 }, { kind: 'dir', gen: 0 }, { kind: 'time', gen: 0, val: 1 }, { kind: 'dir', gen: 2 }, { kind: 'time', gen: 2, val: 2 }, { kind: 'dir', gen: 1 }],
  '*442': [{ kind: 'm', val: 4 }, { kind: 'dir', gen: 0 }, { kind: 'time', gen: 0, val: 1 }, { kind: 'dir', gen: 2 }, { kind: 'time', gen: 2, val: 2 }, { kind: 'dir', gen: 1 }],
  '*632': [{ kind: 'dir', gen: 0 }, { kind: 'm', val: 6 }, { kind: 'time', gen: 0, val: 1 }, { kind: 'time', gen: 1, val: 3 }],
  '*333': [{ kind: 'dir', gen: 0 }, { kind: 'm', val: 3 }, { kind: 'time', gen: 0, val: 1 }, { kind: 'time', gen: 1, val: 2 }, { kind: 'dir', gen: 1 }],
  '442': [{ kind: 'dir', gen: 1 }, { kind: 'm', val: 4 }, { kind: 'time', gen: 0, val: 1 }],
  '333': [{ kind: 'dir', gen: 0 }, { kind: 'm', val: 2 }, { kind: 'time', gen: 0, val: 1 }],
  'o': [{ kind: 'dir', gen: 0 }, { kind: 'dir', gen: 1 }, { kind: 'time', gen: 1, val: 1 }],
};

/** An assignment read back from an address 't<m>.<[r]τ>…' (tcParse, the time half), or { m } for a count with nothing set. */
export function assignmentOf(from, k) {
  if (from && typeof from === 'object') return { m: from.m, time: new Array(k).fill(0), rev: [] };
  const [head, ...vals] = String(from).split('.');
  const m = parseInt(head.slice(1), 10);
  const rev = vals.map((x) => (x[0] === 'r' ? 1 : 0));
  return { m, time: vals.map((x) => mod(parseInt(x[0] === 'r' ? x.slice(1) : x, 10) || 0, m)), rev: rev.some(Boolean) ? rev : [] };
}

export function checkCard(groups) {
  const results = [];
  const bySig = new Map(groups.surfaces.map((s) => [s.sig, surfaceOf(s)]));
  for (const w of WORKED) {
    const S = bySig.get(w.sig);
    if (!S) { results.push({ what: w.what, want: w.want, got: 'no such surface in groups.json', ok: false }); continue; }
    const a0 = assignmentOf(w.from, S.k);
    const r = w.act ? press(S, a0, w.act) : { a: a0, said: '' };
    const line = r.said ? r.said + '.' : '';
    const got = addressOf(r.a);
    let ok = got === w.want && line === w.line;
    let gotText = `${got || '(nothing on)'}${line ? ' “' + line + '”' : ''}`;
    if (w.copies) {
      const c = copiesOf(r.a);
      ok = ok && c.N === w.copies[0] && c.back === w.copies[1];
      gotText += `; ${c.N} kinds of copy, ${c.back} backwards`;
    }
    results.push({ what: w.what, want: `${w.want || '(nothing on)'}${w.line ? ' “' + w.line + '”' : ''}${w.copies ? `; ${w.copies[0]} kinds of copy, ${w.copies[1]} backwards` : ''}`, got: gotText, ok });
  }
  return { ok: results.every((x) => x.ok), results };
}
