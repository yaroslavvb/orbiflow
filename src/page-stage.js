// page-stage.js — the Surface's engine (gl3.js) as the page has it: what a tap on the figure and a turn of it do to the page.

import { loop, request } from './loop.js';
import { perf } from './perf.js';
import { createStage3 } from './gl3.js';

/** An end as the engine names it, from anything that carries one (a tap's hit, a piece's end). */
// (a cross-cap's own k is a length of its shape, figure.js, and no mirror corner: two of them tapped on ×××× were one corner to the page until Wed 23 Dec 2026, and no cut came of it)
const endOf = (e) => (e.f !== undefined ? { f: e.f } : e.k !== undefined && e.kind !== 'cross' ? { k: e.k } : e.s !== undefined ? { c: e.c, s: e.s } : { c: e.c });

/** The key to Unfold and Zip it up over the figure as it has it where nobody has seen it yet, in a wide pane and in any other, [wide, high, from the top], px (page.css, .guest-keys). */
const USUAL = { wide: [136, 48, 8], other: [124, 42, 8] };
/**
 * Where that key stands in the figure's pane, [left, top, right, bottom], px: the figure keeps clear of it (key-room.js). While one of the two is open (`isOpen()`) the key is on its strip, and what is told is where it stood, and will stand
 * again: in a pane of another size, for the screen has been turned meanwhile, where it has it there. null: there is none: under the scissors, with the picture alone on the screen, and on a surface that has neither.
 * key(), pane(): the two elements;  middle(high): the middle of what is clear of a pane so high
 */
export function createKeyOver({ key, pane, isOpen, middle }) {
  let was = null, of = '';                               // (where it stood, and in a pane of which size)
  return () => {
    const k = key(), p = pane().getBoundingClientRect(), size = `${Math.round(p.width)} ${Math.round(p.height)}`;
    if (isOpen()) {
      if (!was || of !== size) { const [w, h, top] = USUAL[p.width > 900 ? 'wide' : 'other'], mid = middle(p.height) || p.width / 2; was = [mid - w / 2, top, mid + w / 2, top + h]; of = size; }
      return was;
    }
    if (!k || k.hidden || !k.getClientRects().length) return (was = null);
    const at = k.getBoundingClientRect(); of = size;
    return (was = [at.left - p.left, at.top - p.top, at.right - p.left, at.bottom - p.top].map((v) => Math.round(v)));
  };
}

export function createPageStage({ page, parts, dom: { $ } }) {
  let placeSeen = null, asideSeen = null;                // (where a hand had put the figure in its pane by the last picture, and how much farther aside it stood for a place of it that a hand holds)
  let hasTurned = false;                                 // (since it was last asked which side of it is to open)
  /**
   * The figure stands as a hand has turned it, and nothing of that goes on. Turned round it opens on its other side, which is then made ahead as well: it takes half a second of work and more, and is not for the picture in which the way sets out.
   * It is asked once after a turn, as the stage falls idle and in each of its pictures, for with a print that runs it never does. (Nothing of it under the hand, one that holds still too: it was some in each picture of a drag)
   */
  function rests() {
    if (!hasTurned || parts.stage.loopState(performance.now()).animating) return;
    hasTurned = false;
    if (parts.loop?.torusPrint?.looksRound()) parts.print.makeOpening();
  }
  return createStage3($('c3'), $('labels3'), {
    onShadersReady: () => { page.pane.dirty3 = true; request(); },
    isUsed: () => !!parts.layout?.shown3(),
    keyOver: createKeyOver({ key: () => $('unf-open'), pane: () => $('c3'), isOpen: () => !!(parts.guests?.unfNow() || parts.guests?.zipNow()), middle: (high) => (parts.stage.camera().openAspect * high) / 2 }),
    roomStays: () => !!parts.guests?.zipNow(),
    sideKeysShift: () => !!parts.catalog,
    onTap: (end) => (page.layout.decomposing ? parts.cuts.choose(end ? parts.cuts.promote(endOf(end)) : null) : null),   // (→ what takes the choice back, as over the Pattern: page-disc.js)
    onChange: () => {
      const veiledNow = !!(page.figure.guestOpaque3 || (parts.stage.veiled && parts.stage.veiled().on));
      if (parts.loop && !veiledNow) parts.loop.fstate.drewSurface3 = true;
      if (page.figure.guestEye) page.figure.guestEye();
      if (!veiledNow) parts.guests?.sawStage?.();
      if (page.choice.sel.length === 2 && page.figure.eyeAt) { const e = parts.stage.eye(); if (e[0] * page.figure.eyeAt[0] + e[1] * page.figure.eyeAt[1] + e[2] * page.figure.eyeAt[2] < 0.9945) { page.pane.dirty3 = true; request(); } }
      const v = parts.stage.view, k = v ? v.az + '|' + v.el + '|' + v.zoom + '|' + v.roll : '', place = v ? parts.stage.place() : [], put = place.join('|'), aside = place.map((at, i) => ([v.x, v.y][i] - at).toFixed(4)).join('|');
      // (two fingers that go along as they pinch may change that alone, and the address has to know)
      if (aside !== asideSeen) { const first = asideSeen === null; asideSeen = aside; if (!first) parts.url.touch(); }
      if (put !== placeSeen) { const first = placeSeen === null; placeSeen = put; if (!first) { parts.url.touch(); parts.meters.getSkipLog()?.recordAction('place'); } }
      if (k !== page.figure.eyeSeen) { const first = page.figure.eyeSeen === null; page.figure.eyeSeen = k; hasTurned = true; if (!first) { parts.url.touch(); if (!parts.stage.turnsItself?.()) parts.meters.getSkipLog()?.recordAction('surface-turn'); } }
      rests();
    },
    onFrame: (at, pace) => parts.meters.recordFrame('surface', at, pace),
    onIdle: () => { parts.meters.endStreak('surface'); rests(); },
    onStill: (at) => parts.meters.noteStill('surface', at),
    pacer: parts.pacer,
    loop,
    perf,
    isWheelZoomKey: () => page.hand.zKeyHeld,
  });
}
