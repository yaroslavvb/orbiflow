// compare.mjs — two logs of one walk, a page before and after, held against each other line for line.
//
// The logs are the same when every line is, in its order, but for two things that a build may do differently and still do
// the same. Each is counted, and the verdict says how often it was let pass:
//
//   the order of the flags and the knobs   window.orbiflow lists them, and their definitions, in the order in which the modules
//                      that define them run, and any module that is moved or split changes it. They are read by name.
//   the order in which different things are listened to and watched   which of two elements is given its listener first, or
//                      whether an observer was set before it, is told by nothing. On one thing and for one kind of event the
//                      order is the order the listeners are called in, and observers of one kind are told in the order they
//                      were set: there it must hold.
//
// (Two listeners alike, on one thing, for one kind of event, are two lines alike: that they changed places is told by what they
// do when it comes, not by their lines.)
//
// Nothing else passes. What a change means to do otherwise is said by whoever makes it, in a file of rules (`--rules`:
// `checkRules` says what stands in one), and stays with that change. The first lines of a visit are the page building itself
// in one run of its script: when they are the same lines in another order, that is told as what it is, with the lines that
// moved, and the rest is held against each other all the same (`--opening-any-order` lets it pass). What must hold there too:
// the order of the listeners of one thing, and the document that comes of it (play.mjs, sayDocument).
import { FRAME, OPENS } from './play.mjs';

const LISTS = 'the flags or the knobs in another order', LISTENERS = 'listeners and observers of different things in another order';
export const OPENING = 'an opening in another order';

const LISTING = /^(says (?:flags|knobs) |\s*gives )(\{.*\})$/;
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** The flags or the knobs: by what holds them, or by their names, which alone have a dot in them (gl3.meshLod). */
const isList = (key, v) => isObject(v) && (key === 'flags' || key === 'knobs' || Object.keys(v).every((name) => /^[a-z]\w*\.\w/i.test(name)));
/** A line that lists the flags or the knobs, with each list in the order of the names; null where it lists none. */
function listsInOrder(line) {
  const m = LISTING.exec(line);
  if (!m) return null;
  const inOrder = (list) => Object.fromEntries(Object.entries(list).sort(([a], [b]) => (a < b ? -1 : 1)));
  const [, said, list] = m, top = /flags|knobs/.exec(said)?.[0] ?? '';
  try { return said + JSON.stringify(JSON.parse(list, (key, v) => (isList(key || top, v) ? inOrder(v) : v))); } catch { return null; }
}
const RULES = [{
  name: LISTS,
  same: (a, b) => { const x = listsInOrder(a); return x !== null && x === listsInOrder(b); },
}];

// (a line that sets or takes away a listener, an observer; and what of it must keep its order)
const LISTENS = /^(?:un)?listen (.+ \S+) (?:\{[^{}]*\}|true|false)$|^(?:observe|unobserve|disconnect) (\w+Observer)\b.*$/;
/** How many lines from here on only add or take away listeners and observers. */
function listeningFrom(lines, at) {
  let end = at;
  while (end < lines.length && LISTENS.test(lines[end])) end++;
  return end - at;
}
/**
 * The first listener or observer among the lines `a` that is not in `b`, or stands in another order there among those of its own
 * thing and kind of event (or of its own kind of observer): its place, or -1 where every one has its like (by a rule of the
 * change's own too).
 */
function listenerApart(a, b, rules = []) {
  const byThing = (lines) => {
    const all = new Map();
    lines.forEach((l, at) => {
      const [, thing, observer] = LISTENS.exec(l) ?? [], key = thing ?? observer;
      if (key) all.set(key, [...(all.get(key) ?? []), at]);
    });
    return all;
  };
  const y = byThing(b), apart = [...byThing(a)].flatMap(([key, places]) => {
    const theirs = y.get(key) ?? [], isAlike = (l, m) => l === m || (m !== undefined && rules.some((r) => r.same?.(l, m)));
    const i = places.findIndex((at, k) => !isAlike(a[at], b[theirs[k]]));
    return i >= 0 ? [places[i]] : theirs.length > places.length ? [places.at(-1)] : [];
  });
  return apart.length ? Math.min(...apart) : -1;
}

/** Where two lists of lines part: an index, or -1. `passed` counts what was let pass, by the rule's name. */
function whereApart(a, b, rules, passed) {
  const let_ = (name, n = 1) => passed.set(name, (passed.get(name) || 0) + n);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] === b[i]) continue;
    if (a[i] === undefined || b[i] === undefined) return i;
    const rule = rules.find((r) => r.same?.(a[i], b[i]));
    if (rule) { let_(rule.name); continue; }
    const n = listeningFrom(a, i);
    if (!n || n !== listeningFrom(b, i) || listenerApart(a.slice(i, i + n), b.slice(i, i + n)) >= 0) return i;
    let_(LISTENERS, n);
    i += n - 1;
  }
  return -1;
}

/** A log in its parts: an opening (to the first frame's end), what follows it, the second opening, and what follows that. */
export function partsOf(lines) {
  const parts = [], from = (name, at) => {
    if (parts.length) parts.at(-1).to = at;
    parts.push({ name, from: at, to: lines.length, isOpening: name.startsWith('the opening') });
  };
  let visits = 0;
  lines.forEach((l, i) => {
    if (l.startsWith(OPENS)) from(++visits === 1 ? 'the opening' : 'the opening of the second visit', i);
    else if (i === 0) from('the log', 0);
    else if (l === `${FRAME}0`) from(visits === 1 ? 'the walk' : 'the second visit', i + 1);
  });
  return parts;
}

/** The lines that stand elsewhere in `b`: those of `a` that are not in the longest run of lines both have in one order. */
function movedLines(a, b) {
  let from = 0, end = 0;
  while (from < a.length && a[from] === b[from]) from++;
  while (end < a.length - from && a.at(-1 - end) === b.at(-1 - end)) end++;
  const x = a.slice(from, a.length - end), y = b.slice(from, b.length - end), width = y.length + 1;
  // (how many lines of x from i on and of y from j on can be had in one order)
  const long = new Uint32Array((x.length + 1) * width), at = (i, j) => i * width + j;
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      long[at(i, j)] = x[i] === y[j] ? long[at(i + 1, j + 1)] + 1 : Math.max(long[at(i + 1, j)], long[at(i, j + 1)]);
    }
  }
  const moved = [];
  for (let i = 0, j = 0; i < x.length;) {
    if (j < y.length && x[i] === y[j]) { i++; j++; }
    else if (j < y.length && long[at(i, j + 1)] >= long[at(i + 1, j)]) j++;
    else moved.push(from + i++);
  }
  return moved;
}
/** The same lines in whatever order, but for those that a rule takes for the same. */
function sameBag(a, b, rules) {
  const left = new Map(), extra = [];
  for (const l of a) left.set(l, (left.get(l) || 0) + 1);
  for (const l of b) if (left.get(l)) left.set(l, left.get(l) - 1); else extra.push(l);
  const missing = [...left].flatMap(([l, n]) => Array(n).fill(l));
  return missing.length === extra.length && missing.every((l) => {
    const i = extra.findIndex((x) => rules.some((r) => r.same?.(l, x)));
    if (i >= 0) extra.splice(i, 1);
    return i >= 0;
  });
}

/** A log without the lines that a rule leaves out, and where in the log a line of it stood. */
function without(lines, rules, passed) {
  const leaving = rules.filter((r) => r.drop);
  if (!leaving.length) return [lines, (at) => at];
  const places = [];
  lines.forEach((l, at) => {
    const rule = leaving.find((r) => r.drop(l));
    if (rule) passed.set(rule.name, (passed.get(rule.name) || 0) + 1); else places.push(at);
  });
  return [places.map((at) => lines[at]), (at) => places[at] ?? lines.length];
}

/**
 * Two logs → { same, apart, orders, passed }.
 *   apart    where they part and nothing explains it: { part, a, b } with the two lines' places; null where they do not
 *   orders   openings with the same lines in another order: [{ part, moved: [places in a] }]; told also where that is let pass
 *   passed   what was let pass: a Map of names and how many lines
 */
export function compareLogs(linesA, linesB, { rules = [], openingAnyOrder = false } = {}) {
  const all = [...RULES, ...rules], passed = new Map(), orders = [];
  const [a, placeA] = without(linesA, rules, passed), [b, placeB] = without(linesB, rules, passed);
  const partsA = partsOf(a), partsB = partsOf(b);
  let apart = null;
  for (let i = 0; i < Math.max(partsA.length, partsB.length) && !apart; i++) {
    const p = partsA[i], q = partsB[i];
    if (!p || !q) { apart = { part: (p || q).name, a: p?.from ?? a.length, b: q?.from ?? b.length }; break; }
    const x = a.slice(p.from, p.to), y = b.slice(q.from, q.to), counted = new Map(passed), at = whereApart(x, y, all, counted);
    if (at < 0) { for (const [name, n] of counted) passed.set(name, n); continue; }
    // (an opening is looked at with its lists of flags in order: what is left moved is what the page does at another time)
    const [m, n] = [x, y].map((lines) => lines.map((l) => listsInOrder(l) ?? l));
    if (!p.isOpening || !sameBag(m, n, rules)) { apart = { part: p.name, a: p.from + at, b: q.from + at }; break; }
    const listener = listenerApart(m, n, rules);
    if (listener >= 0) { apart = { part: p.name, a: p.from + listener, b: q.from + at }; break; }
    const moved = movedLines(m, n).map((i) => p.from + i);
    orders.push({ part: p.name, moved });
    if (openingAnyOrder) passed.set(OPENING, (passed.get(OPENING) || 0) + moved.length);
  }
  if (apart) Object.assign(apart, { a: placeA(apart.a), b: placeB(apart.b) });
  for (const o of orders) o.moved = o.moved.map(placeA);
  return { same: !apart && (openingAnyOrder || !orders.length), apart, orders, passed };
}

/**
 * A file of rules, for what a change means to do otherwise: `export const rules = [{ name, why, same, drop }]`, with one or
 * both of `same(before, after)`, whether two lines that stand at one place say the same, and `drop(line)`, whether a line
 * is left out of both logs. Every rule says why.
 */
export function checkRules(rules, file) {
  if (!Array.isArray(rules)) throw new Error(`${file}: it exports no list of rules (export const rules = [{ name, why, same, drop }])`);
  const bad = rules.find((r) => !r.name || !r.why || (typeof r.same !== 'function' && typeof r.drop !== 'function'));
  if (bad) throw new Error(`${file}: a rule has a name, a why, and same(before, after) or drop(line): ${JSON.stringify(bad)}`);
  return rules;
}

/** Which visit and which frame a line belongs to: [visit from 1, frame], with the last thing the hand did. */
export function momentOf(lines, at) {
  let visit = 0, frame = -1, hand = '';
  for (let i = 0; i < at && i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith(OPENS)) { visit++; frame = -1; hand = ''; } else if (l.startsWith(FRAME)) frame = Number(l.slice(FRAME.length));
    else if (l.startsWith('> ') || l.startsWith('-- ')) hand = l;
  }
  return { visit, frame: frame + 1, hand };
}
