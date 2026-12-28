// sig-pad.js — Touch-only reduced Orbifold symbol keypad: its keys, and what each does to the name in the field, at the caret.

/** The field's own limit (its maxlength). */
export const PAD_MAX = 32;

const sign = (id, say, show = id) => ({ id, kind: 'sign', put: id, show, say });

/** The keys, row by row. id: the key; kind: 'sign' types `put`, 'back' deletes, 'kbd' hands the field to the
 *  system's keyboard, 'done' puts the pad away; show: what is printed on it; say: its name for a reader. Row 0 holds
 *  all ten digits in standard keyboard order 1..9 0 (his notes of Mon 14 Dec 2026, 21:01); row 1 holds the orbifold
 *  marks with Delete; row 2 holds parentheses, bar, system keyboard and Done. */
export const PAD_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((d) => sign(d, d)),
  [
    sign('o', 'o: a handle'), sign('f', 'f: a funnel'), sign('∗', 'star: a mirror'), sign('•', 'dot: a rosette, the plane about one point'),
    sign('×', 'x: a crosscap'), sign('∞', 'infinity: a cusp'),
    { id: 'back', kind: 'back', put: '', show: '⌫', say: 'Delete' },
  ],
  [
    sign('(', 'open parenthesis: an order of ten or more is written (12)'), sign(')', 'close parenthesis'),
    sign('|', 'bar: a half-funnel'),
    { id: 'kbd', kind: 'kbd', put: '', show: '', say: 'The keyboard, for anything else' },
    { id: 'done', kind: 'done', put: '', show: '', say: 'Done' },
  ],
];

const KEYS = new Map(PAD_ROWS.flat().map((k) => [k.id, k]));
export const padKey = (id) => KEYS.get(id) || null;

/**
 * What a press does to the text.
 *   state   { text, start, end }: the field's text; the caret, or the ends of a selection (left out: the end of the text)
 *   id      the key
 * Returns { text, caret, did }: did is false where the press changes nothing (a key that types nothing, a
 * sign that would pass the limit, Delete at the start of the text).
 */
export function padPress(state, id, max = PAD_MAX) {
  const text = String(state.text ?? ''), len = text.length;
  const at = (v, d) => (Number.isInteger(v) ? Math.min(len, Math.max(0, v)) : d);
  let a = at(state.start, len), b = at(state.end, a);
  if (b < a) [a, b] = [b, a];
  const same = { text, caret: b, did: false };
  const key = KEYS.get(id);
  if (!key) return same;
  if (key.kind === 'back') {
    if (a === b) {
      if (a === 0) return same;
      // (one character back: two units where a pair of them makes one, as in a sign pasted from elsewhere)
      const lo = text.charCodeAt(a - 1), hi = a > 1 ? text.charCodeAt(a - 2) : 0;
      a -= lo >= 0xdc00 && lo <= 0xdfff && hi >= 0xd800 && hi <= 0xdbff ? 2 : 1;
    }
    return { text: text.slice(0, a) + text.slice(b), caret: a, did: true };
  }
  if (key.kind !== 'sign') return same;
  const next = text.slice(0, a) + key.put + text.slice(b);
  if (next.length > max) return same;
  return { text: next, caret: a + key.put.length, did: true };
}

/**
 * Normalize shorthand signs typed or pasted into the orbifold box while keeping the caret in place:
 *   infinity / inf / i -> ∞,  s -> ∗,  and a dot '.' -> central dot '•' (his note of Sun 13 Dec 2026, 11:59),
 * leaving '.' as a separator when followed by a digit, '(' or '∞' (e.g. 2.3.13, o.12, 2.3.∞).
 */
export function formatTypedSig(value, caret = null) {
  const v = String(value ?? '');
  // (typed letter by letter the i is an ∞ before the word is whole: ∞nf, and then ∞∞n∞ty)
  const words = (s) => s.replace(/infinity|inf|∞nf|∞∞n∞ty/gi, '∞');
  const text = words(v)
    .replace(/i/gi, '∞')
    .replace(/s/gi, '∗')
    .replace(/\.(?![0-9(∞])/g, '•')
    .replace(/•(?=[0-9(∞])/g, '.');
  if (text === v) return { text: v, caret, changed: false };
  const cut = caret === null || caret === undefined
    ? null
    : words(v.slice(0, caret)).length;
  return { text, caret: cut, changed: true };
}
