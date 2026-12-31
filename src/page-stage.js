// page-stage.js — the Surface's engine (gl3.js) as the page has it: what a tap on the figure and a turn of it do to the page.

import { loop, request } from './loop.js';
import { perf } from './perf.js';
import { createStage3 } from './gl3.js';

/** An end as the engine names it, from anything that carries one (a tap's hit, a piece's end). */
// (a cross-cap's own k is a length of its shape, figure.js, and no mirror corner: two of them tapped on ×××× were one corner to the page until Wed 23 Dec 2026, and no cut came of it)
const endOf = (e) => (e.f !== undefined ? { f: e.f } : e.k !== undefined && e.kind !== 'cross' ? { k: e.k } : e.s !== undefined ? { c: e.c, s: e.s } : { c: e.c });

export function createPageStage({ page, parts, dom: { $ } }) {
  let placeSeen = null;                                  // (where a hand had put the figure in its pane by the last picture)
  /** The key to Unfold and Zip it up over the figure as it has it where nobody has seen it yet, in a wide pane and in any other, [wide, high, from the top], px (page.css, .guest-keys). */
  const USUAL = { wide: [136, 48, 8], other: [124, 42, 8] };
  let keyAt = null;
  /**
   * Where that key stands in the figure's pane, [left, top, right, bottom], px: the figure keeps clear of it (key-room.js). While one of the two is open the key is on its strip, and what is told is where it stood, and will stand again. null:
   * there is none: under the scissors, with the picture alone on the screen, and on a surface that has neither.
   */
  function keyOver() {
    const key = $('unf-open'), pane = $('c3').getBoundingClientRect();
    if (parts.guests?.unfNow() || parts.guests?.zipNow()) {
      if (!keyAt) { const [w, h, top] = USUAL[pane.width > 900 ? 'wide' : 'other'], mid = ((parts.stage.camera().openAspect * pane.height) || pane.width) / 2; keyAt = [mid - w / 2, top, mid + w / 2, top + h]; }
      return keyAt;
    }
    if (!key || key.hidden || !key.getClientRects().length) return (keyAt = null);
    const at = key.getBoundingClientRect();
    return (keyAt = [at.left - pane.left, at.top - pane.top, at.right - pane.left, at.bottom - pane.top].map((v) => Math.round(v)));
  }
  return createStage3($('c3'), $('labels3'), {
    onShadersReady: () => { page.pane.dirty3 = true; request(); },
    isUsed: () => !!parts.layout?.shown3(),
    keyOver,
    sideKeysShift: () => !!parts.catalog,
    onTap: (end) => (page.layout.decomposing ? parts.cuts.choose(end ? parts.cuts.promote(endOf(end)) : null) : null),   // (→ what takes the choice back, as over the Pattern: page-disc.js)
    onChange: () => {
      const veiledNow = !!(page.figure.guestOpaque3 || (parts.stage.veiled && parts.stage.veiled().on));
      if (parts.loop && !veiledNow) parts.loop.fstate.drewSurface3 = true;
      if (page.figure.guestEye) page.figure.guestEye();
      if (!veiledNow) parts.guests?.sawStage?.();
      if (page.choice.sel.length === 2 && page.figure.eyeAt) { const e = parts.stage.eye(); if (e[0] * page.figure.eyeAt[0] + e[1] * page.figure.eyeAt[1] + e[2] * page.figure.eyeAt[2] < 0.9945) { page.pane.dirty3 = true; request(); } }
      const v = parts.stage.view, k = v ? v.az + '|' + v.el + '|' + v.zoom + '|' + v.roll : '', put = v ? parts.stage.place().join('|') : '';
      if (put !== placeSeen) { const first = placeSeen === null; placeSeen = put; if (!first) { parts.url.touch(); parts.meters.getSkipLog()?.recordAction('place'); } }
      if (k !== page.figure.eyeSeen) { const first = page.figure.eyeSeen === null; page.figure.eyeSeen = k; if (!first) { parts.url.touch(); if (!parts.stage.turnsItself?.()) parts.meters.getSkipLog()?.recordAction('surface-turn'); } }
    },
    onFrame: (at, pace) => parts.meters.recordFrame('surface', at, pace),
    onIdle: () => parts.meters.endStreak('surface'),
    onStill: (at) => parts.meters.syncMon.idle(at),
    pacer: parts.pacer,
    loop,
    perf,
    isWheelZoomKey: () => page.hand.zKeyHeld,
  });
}
