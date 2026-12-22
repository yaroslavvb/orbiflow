// page-stage.js — the Surface's engine (gl3.js) as the page has it: what a tap on the figure and a turn of it do to the page.

import { loop, request } from './loop.js';
import { perf } from './perf.js';
import { createStage3 } from './gl3.js';

/** An end as the engine names it, from anything that carries one (a tap's hit, a piece's end). */
const endOf = (e) => (e.f !== undefined ? { f: e.f } : e.k !== undefined ? { k: e.k } : e.s !== undefined ? { c: e.c, s: e.s } : { c: e.c });

export function createPageStage({ page, parts, dom: { $ } }) {
  return createStage3($('c3'), $('labels3'), {
    asyncCompile: true,
    onShadersReady: () => { page.pane.dirty3 = true; request(); },
    sideKeysShift: () => !!parts.catalog?.bookWalks(),
    onTap: (end) => { if (!page.layout.decomposing) return; parts.cuts.choose(end ? parts.cuts.promote(endOf(end)) : null); },
    onChange: () => {
      const veiledNow = !!(page.figure.guestOpaque3 || (parts.stage.veiled && parts.stage.veiled().on));
      if (parts.loop && !veiledNow) parts.loop.fstate.drewSurface3 = true;
      if (page.figure.guestEye) page.figure.guestEye();
      if (page.choice.sel.length === 2 && page.figure.eyeAt) { const e = parts.stage.eye(); if (e[0] * page.figure.eyeAt[0] + e[1] * page.figure.eyeAt[1] + e[2] * page.figure.eyeAt[2] < 0.9945) { page.pane.dirty3 = true; request(); } }
      const v = parts.stage.view, k = v ? v.az + '|' + v.el + '|' + v.zoom + '|' + v.roll : '';
      if (k !== page.figure.eyeSeen) { const first = page.figure.eyeSeen === null; page.figure.eyeSeen = k; if (!first) { parts.url.touch(); parts.meters.getSkipLog()?.recordAction('surface-turn'); } }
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
