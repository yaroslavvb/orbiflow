

/** Where a view ('unf' or 'zip') and its parts stand on the screen, what the page round it still takes, and the view's own state.
 *  One key carries both views since his note of Mon 14 Dec 2026, 10:00 ("merged into a single icon"): `key` is its box,
 *  `keyKind` the view it has up or would bring, `pressed` whether it says a view is up. `swap` is the switch to the other
 *  view, the last key of the strip (null where the other view can never be), `swapGray` when it only says why not. */
export const gvLay = (pg, v) => pg.evaluate((v) => {
  const el = (id) => document.getElementById(id);
  const r = (id) => { const b = el(id).getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, w: b.width, h: b.height }; };
  const hit = (id) => { const e = el(id); if (!e) return false; const b = e.getBoundingClientRect(); if (!(b.width > 0)) return false; const h = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!h && (h === e || e.contains(h)); };
  const de = document.documentElement, root = el(v + 'view'), keys = [v + '-next'], sw = el(v + '-kind'), one = el('unf-open');
  const cap = el(v + '-cap'), cb = cap.getBoundingClientRect(), cs = getComputedStyle(cap);
  return {
    view: (v === 'unf' ? window.orbiflow.unfold : window.orbiflow.zip).state(),
    stage: r('stage3'), root: r(v + 'view'), nav: r(v + '-nav'), rail: r(v + '-scrub'), next: r(keys[0]), swap: sw.hidden ? null : r(v + '-kind'), swapName: sw.getAttribute('aria-label') || '', swapGray: sw.dataset.none === '1', key: one.hidden ? null : r('unf-open'), keyKind: one.dataset.kind || '', foldKey: !!el('unf-fold'),
    inStage: !!root.parentElement && root.parentElement.id === 'stage3', hidden: root.hidden,
    over: de.classList.contains('unf-open') || de.classList.contains('zip-open'), held: getComputedStyle(de).overflowY === 'hidden',
    gone: ['zip-first', 'zip-close', 'zip-h', 'zip-title', 'unf-close', 'unf-reset', 'unf-h', 'unf-title', 'unf-stage', 'zip-open', 'zip-back', 'zip-help', 'zip-pop', 'unf-help', 'unf-pop'].filter((id) => el(id)),
    pressed: one.getAttribute('aria-pressed'), guest: el('stage3').dataset.guest || '',
    hits: { key: hit('unf-open'), swap: !sw.hidden && hit(v + '-kind'), reset: hit('reset2'), tab: hit('tab-pattern'), field: hit('custom-in') },
    focus: document.activeElement ? document.activeElement.id : '',
    words: keys.concat([v + '-kind', 'unf-open']).map((id) => el(id).textContent.trim()).join(''), names: keys.map((id) => el(id).getAttribute('aria-label') || ''), off: keys.map((id) => !!el(id).disabled),
    capAway: cb.width <= 1.5 && cb.height <= 1.5 && cs.display !== 'none' && cs.visibility !== 'hidden' && cap.getAttribute('aria-live') === 'polite',
    under: [el('c3').style.opacity, el('labels3').style.opacity].join('|'),
  };
}, v);
