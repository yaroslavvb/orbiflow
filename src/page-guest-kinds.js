// page-guest-kinds.js — The Surface's one key when closed, and a fixed pair of choices when open.
//
// His notes of Mon 14 Dec 2026. 10:00: "currently I have two indicators, the zip view and the unfolding view. I think
// it should be merged into a single icon so I can toggle. I can, like, click and I will have a selector of, one will
// give Conway's zip proof and another one will give an option unfolding". 15:12: "I'm going to have a selector in the
// unfold, which can select between the zip proof and the unfolding, and it will reuse the play bar."
//
// What is on the page:
//   the key      one. With none up it stands at the top of the Surface, in the middle, and says which guest a press
//                brings, "Unfold!" or "Zip it up!": his notes of Sun 20 Dec 2026, 11:25, and Mon 21 Dec, 12:19, "so that
//                people know to click it". (It was a small key at the lower right from Mon 7 Dec, 10:46.) With one up it
//                is the last key but one, or the last, of that guest's strip, shows the guest, and a press shuts it.
//   the switch   the other guest, if available. The Zip switch precedes the key and the Unfold switch follows
//                it in the DOM. Showing just one keeps the icons and tab order fixed while the highlight moves.
//
// One piece of state, `kind`: the guest he chose last, 'unf' or 'zip' (DESIGN_PRINCIPLES.md, 5). Only a press on a
// switch changes it. No surface, print or chart resets it, and the address says it where it is not Unfold (gk=zip).
// On a surface that has not the guest he chose, the key brings the other one, and his choice stays for the next
// surface.
//
// One predicate, guestKeys: the keys' look, their press, the page's state (orbiflow.state().guest) and the checks
// read it (principle 6: a key acts, or is gray with a reason, or is not there).

export const GUEST_KINDS = ['unf', 'zip'];
export const GUEST_DEFAULT = 'unf';
export const otherKind = (k) => (k === 'zip' ? 'unf' : 'zip');
/** The kind an address names (gk=), or null where it names none. */
export const kindOf = (s) => (GUEST_KINDS.includes(s) ? s : null);

/**
 * What the key and the two switches are, for a surface.
 *   kind   the guest he chose last
 *   open   the guest that is up, or ''
 *   can    { unf, zip }  has this surface the guest
 *   why    { unf, zip }  where it has not: why, in a few words, if it may have one yet ('' where it never can)
 * -> { key: { hidden, kind, why }, swap: { unf: { hidden, why }, zip: { hidden, why } } }
 *   key.kind   the guest the key shows: the one that is up, else the one a press brings, else the one it is gray for
 *   key.why    the key is gray, and a press says this
 *   swap.unf   the switch from Unfold to Zip it up. swap.zip goes from Zip it up to Unfold.
 *              hidden where the other guest can never be; gray with `why` where it is only not made yet
 */
export function guestKeys({ kind = GUEST_DEFAULT, open = '', can = {}, why = {} } = {}) {
  const mine = kindOf(kind) || GUEST_DEFAULT, other = otherKind(mine);
  const brings = can[mine] ? mine : can[other] ? other : '';
  let key;
  if (kindOf(open)) key = { hidden: false, kind: open, why: '' };
  else if (brings) key = { hidden: false, kind: brings, why: '' };
  else if (why[mine]) key = { hidden: false, kind: mine, why: why[mine] };
  else if (why[other]) key = { hidden: false, kind: other, why: why[other] };
  else key = { hidden: true, kind: mine, why: '' };
  const swap = {};
  for (const from of GUEST_KINDS) {
    const to = otherKind(from);
    swap[from] = can[to] ? { hidden: false, why: '' } : why[to] ? { hidden: false, why: why[to] } : { hidden: true, why: '' };
  }
  return { key, swap };
}

/** How each guest is named on a key: its title, and the longer words for a reader of the screen. */
const SAYS = {
  unf: { name: 'Unfold', title: 'Unfold this surface into its tile', label: 'Unfold: see this surface open into its flat tile, and the tile make the pattern', swapLabel: 'Unfold instead: see this surface open into its flat tile, and the tile make the pattern' },
  zip: { name: 'Zip it up', title: 'Zip it up: see this surface made from its pieces, a zip at a time', label: 'Zip it up: see this surface made from its pieces, a zip at a time', swapLabel: 'Zip it up instead: see this surface made from its pieces, a zip at a time' },
};
const lower = (s) => (s ? s[0].toLowerCase() + s.slice(1) : '');

/**
 * createGuestKinds(deps) -> { kind, load, press, swap, sync, state }
 *   deps  { key, swaps: { unf, zip }, can(kind), why(kind), isOpen() -> 'unf' | 'zip' | '', open(kind) -> opened?,
 *           close(), record(op, detail), changed(), moved() }
 *         key: the Surface's key; swaps.unf: the switch from Unfold, swaps.zip: the one from Zip;
 *         open(kind): the guest comes up as its key has always brought it (Unfold plays by itself, Zip it up stands
 *         at its pieces); record: the telemetry's line of events; changed: his choice changed (the address follows);
 *         moved: the key over the figure has come, or gone, or has another word (the figure keeps clear of it)
 */
export function createGuestKinds({ key = null, swaps = {}, can = () => false, why = () => '', isOpen = () => '', open = () => false, close = () => {}, record = () => {}, changed = () => {}, moved = () => {} } = {}) {
  let kind = GUEST_DEFAULT, stood = '';
  // The active view handles its own keys (including Home and End) on its root. Keep the
  // selector inside that root while open and restore its place on the Surface on close.
  const selector = key?.closest?.('.guest-keys');
  const home = selector?.parentElement, next = selector?.nextSibling;
  const view = () => ({ kind, open: isOpen(), can: { unf: !!can('unf'), zip: !!can('zip') }, why: { unf: why('unf') || '', zip: why('zip') || '' } });
  const attr = (el, name, v) => { if (el.getAttribute(name) !== v) el.setAttribute(name, v); };
  /** A key that is gray with a reason: it still takes a press, which says the reason (key-note.js). */
  function gray(el, reason) {
    const none = reason ? '1' : '0';
    if (el.dataset.none !== none) el.dataset.none = none;
    if ((el.dataset.why || '') !== reason) el.dataset.why = reason;
    attr(el, 'aria-disabled', String(!!reason));
  }
  /** The keys as the surface and what is up have them. Cheap, and safe to call at every change. */
  function sync() {
    const v = view(), k = guestKeys(v);
    if (home) {
      const host = v.open ? selector.ownerDocument.getElementById(v.open + 'view') : home;
      if (host && host !== selector.parentElement) host.insertBefore(selector, host === home ? next : null);
    }
    if (key) {
      if (key.hidden !== k.key.hidden) key.hidden = k.key.hidden;
      if (key.dataset.kind !== k.key.kind) key.dataset.kind = k.key.kind;
      gray(key, k.key.why);
      attr(key, 'aria-pressed', String(!!v.open));
      const says = SAYS[k.key.kind];
      attr(key, 'title', v.open ? 'Close ' + says.name : k.key.why || says.title);
      attr(key, 'aria-label', k.key.why ? says.name + ': ' + lower(k.key.why) : says.label);
      // (the word on it, which page.css shows over the figure alone: an invitation, or where the key is gray a name)
      const word = says.name + (k.key.why ? '' : '!');
      if (key.dataset.says !== word) key.dataset.says = word;
      const stands = v.open || k.key.hidden ? '' : word;
      if (stands !== stood) { stood = stands; moved(); }
    }
    for (const from of GUEST_KINDS) {
      const el = swaps[from];
      if (!el) continue;
      const s = k.swap[from], says = SAYS[otherKind(from)];
      const hidden = v.open !== from || s.hidden;
      if (el.hidden !== hidden) el.hidden = hidden;
      gray(el, s.why);
      attr(el, 'title', s.why || says.name);
      attr(el, 'aria-label', s.why ? says.name + ': ' + lower(s.why) : says.swapLabel);
    }
    return k;
  }
  return {
    /** The guest he chose last. */
    kind: () => kind,
    /** An address was read: its choice, or the page's own where it names none. */
    load(k) { kind = kindOf(k) || GUEST_DEFAULT; sync(); },
    /**
     * A press on the Surface's key: what is up is shut; else the guest it shows comes up; a gray key says why.
     * -> { ok, why }: ok false where the press could do nothing; why: the words to say beside the key.
     */
    press() {
      if (isOpen()) { close(); sync(); return { ok: true, why: '' }; }
      const k = guestKeys(view()).key;
      if (k.hidden) return { ok: false, why: '' };
      if (k.why) { sync(); return { ok: false, why: k.why }; }
      const ok = open(k.kind) !== false && isOpen() === k.kind;
      sync();
      return { ok, why: '' };
    },
    /**
     * A press on the switch of the strip of guest `from`: the other guest takes its place, and is his choice from
     * here on. -> { ok, why }, as press.
     */
    swap(from) {
      if (!kindOf(from) || from !== isOpen()) return { ok: false, why: '' };
      const to = otherKind(from), s = guestKeys(view()).swap[from];
      if (s.hidden) return { ok: false, why: '' };
      if (s.why) return { ok: false, why: s.why };
      const was = kind;
      kind = to;
      const ok = open(to) !== false && isOpen() === to;
      if (!ok) kind = was;
      sync();
      if (ok) {
        record('guest-kind', { to });
        // The pressed key now occupies the selected icon's slot. Keep focus on that icon.
        if (key && !key.hidden && typeof key.focus === 'function') { try { key.focus({ preventScroll: true }); } catch { /* an older browser: no matter */ } }
        changed();
      }
      return { ok, why: '' };
    },
    sync,
    /** For the page's state and the checks: his choice, what is up, and the keys as guestKeys has them. */
    state() { const v = view(); return { kind, open: v.open, can: v.can, why: v.why, ...guestKeys(v) }; },
  };
}
