

/** The keys on the Surface: where they stand in the box, and whether a press reaches them. `mid`: how far to the right of
 *  the middle of the picture, or of what the card leaves of it in a wide window, a key's own middle is. One key carries
 *  Unfold and Zip it up since his note of Mon 14 Dec 2026, 10:00 ("it should be merged into a single icon"): `unf` is
 *  that key's box, `kind` the view it has up or would bring, and `guest` what the page's one predicate says of the key
 *  and of the two switches (page-guest-kinds.js). */
export const gvCorner = (pg) => pg.evaluate(() => {
  const g = document.getElementById('stage3').getBoundingClientRect(), card = document.querySelector('main.app').getBoundingClientRect();
  const free = document.documentElement.matches('.bleed:not(.toy, .full)') && card.left > g.left + 1 ? card.left - g.left : g.width;
  const box = (id) => { const e = document.getElementById(id); if (!e || e.hidden || getComputedStyle(e).display === 'none') return null; const r = e.getBoundingClientRect(); if (!(r.width > 0)) return null; const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { left: r.left - g.left, top: r.top - g.top, right: g.right - r.right, bottom: g.bottom - r.bottom, mid: r.left + r.width / 2 - g.left - free / 2, w: r.width, h: r.height, hit: !!h && (h === e || e.contains(h)) }; };
  const b = document.getElementById('unf-open');
  // (none, why, off: a surface with no unfolding has the key all the same, gray, and it says why: principle 6)
  return { unf: box('unf-open'), kind: b.dataset.kind || '', guest: window.orbiflow.state().guest, reset: box('reset3'), text: b.textContent.trim(), name: b.getAttribute('aria-label') || '', icon: !!b.querySelector('svg'), shut: document.getElementById('unfview').hidden, key: window.orbiflow.state().unfold, pressed: b.getAttribute('aria-pressed'), controls: b.getAttribute('aria-controls'), none: b.dataset.none || '', why: b.dataset.why || '', off: b.getAttribute('aria-disabled') || '' };
});

/** Unfold on a surface that has no unfolding (principle 6: a press acts, or the key is gray with its reason, or it is
 *  away). `gone`: it can never be unfolded, so Unfold is nowhere, on the key or as a switch. Else it is not made yet:
 *  where there is something to zip the key brings Zip it up and Unfold is the gray switch at the end of the zipper's
 *  strip, with the reason; where there is nothing to zip either the key itself is Unfold's, gray, with the reason. */
export const gvNoUnfold = (q, why, gone) => {
  const g = q.guest, sw = g.swap.zip;
  if (g.can.unf || g.open) return false;
  if (gone) return sw.hidden && (q.unf === null ? g.key.hidden : g.can.zip && q.kind === 'zip' && q.none !== '1');
  if (g.can.zip) return !!q.unf && q.kind === 'zip' && q.none !== '1' && q.off !== 'true' && !sw.hidden && sw.why === why;
  return !!q.unf && q.kind === 'unf' && q.none === '1' && q.off === 'true' && q.why === why;
};
