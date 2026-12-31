// page-disc.js — the pattern's engine (disc.js) as the page has it: what a tap, a drag, a turn, a pinch and a brush on the
// pattern do to the page.
//   chainGlOf(disc)   the pattern's WebGL context, for the meters

import { request } from './loop.js';
import { createDisc } from './disc.js';
import { createStripLevel } from './strip-level.js';

export function createPageDisc({ page, ask, parts, dom: { $ } }) {
  const print = page.print;
  return createDisc($('c2'), {
    asyncCompile: true,
    // (and what is made ahead at rest is made again: a picture that rested before its painter was there had nothing of it, and
    // the first move of a hand then did. So is the picture by which the painter is warm for the end of Unfold)
    // (and over a fluid the pane is drawn where its own word for it says so: the painter that has the marks on a ball came after the
    //  first picture, and was asked for them only when something moved)
    // (again: the picture is as it was, and is only painted over a program's first draw, as the page has them made once a second at rest. A shape beside it that wears the print keeps what it has: not where somebody else has asked for a picture, nor where a program that this one waited for comes before it is painted)
    onShadersReady: (again = false) => { parts.fluid?.setOverlayDirty(true); if (parts.loop) { parts.loop.draw2In.warmedKey = ''; if (!again || !page.pane.dirty2) parts.loop.torusPrint.comesAgain(again); parts.loop.torusPrint.painterCame(); } page.pane.dirty2 = true; request(); },
    onAway: () => { parts.fluid?.setOverlayDirty(true); page.pane.dirty2 = true; request(); },
    // (at the end of Unfold a tap starts no Play: the figure's tab has no key that would stop it)
    // (→ what takes back what the tap has done: two taps on one place are a zoom, and choose nothing and turn nothing)
    onTap: (p, unit) => {
      if (parts.openHand.has()) return null;
      if (page.layout.decomposing) { const hit = parts.pick.hitAt(p, unit); return parts.cuts.choose(hit ? parts.cuts.promote(hit) : null); }
      if (page.hand.goCaught || !parts.play.playAt(p, unit)) return null;
      const turn = parts.play.getPlay();
      return () => parts.play.takeBack(turn);
    },
    onPan: (from, to, batch = false, anew = false, source = 'drag') => {
      parts.meters.getSkipLog()?.recordAction(source);
      page.hand.glide = null; parts.play.handOnPlay(); parts.cuts.unslide();
      if (!page.hand.inTick) parts.loop.beforePan();
      const meter = parts.meters.getPanDrift(), sample = meter?.begin(page.view.m, parts.disc, source);
      const moved = parts.camera.movePattern(from, to, batch, anew, sample, false, source !== 'wheel');
      if (sample) meter.finish(sample, page.view.m, parts.disc, from, to, moved !== false);
      // (→ false: what runs on by itself is over. The wall of a cusp let an eighth of each of its steps through, or refused Play's own after it, and Play, which finds its way out of there anew in each picture, went back as far: the picture shivered to and fro for up to two and a
      // half seconds. Until Wed 30 Dec 2026)
      return !(parts.camera.isAtCusp() && parts.play.getPlay()?.kind === 'go');
    },
    onTurn: (p, a, held = false) => {
      parts.meters.getSkipLog()?.recordAction('turn');
      page.hand.glide = null; parts.play.handOnPlay(); parts.cuts.unslide();
      if (!page.hand.inTick) parts.loop.beforePan();
      parts.camera.turnPattern(p, a, false, false, null, held);
    },
    turnStops: (x, y) => parts.pick.turnStops(x, y),
    // (the whole picture goes along with the hand, and the surface lies still in it: a slide under Play, a run and Play itself go on in it)
    onPlace: (dx, dy) => { parts.meters.getSkipLog()?.recordAction('place'); return parts.camera.movePlace(dx, dy); },
    onPanEnd: () => {
      parts.pane.settleAll();
      if (!page.hand.inTick) parts.pane.panePush(false);
      page.hand.probedSlideId = null;
      if (!parts.loop.torusPrint.steady) { parts.fluid.setOverlayDirty(true); page.pane.dirty2 = true; }
      request();
      parts.url.touch();
    },
    onMotion: () => request(),
    levels: createStripLevel({ page, parts }),
    onZoom: (factor, x, y, fromTwin = false, source, dLogZ = NaN) => {
      if (print.torusMode === 'paint' && !parts.disc.isElsewhere()) return undefined;   // (the pattern is the painted surface's coat: it stands at the coat's own zoom)
      page.hand.glide = null; parts.cuts.unslide();
      const res = parts.camera.zoomPattern(factor, x, y, dLogZ, source === 'tap');
      const sl = parts.meters.getSkipLog();
      if (sl) {
        if (typeof sl.recordZoom === 'function') {
          const box = parts.disc.rect();
          sl.recordZoom(ask.zoomTold(), box.width > 0 && Number.isFinite(x) ? x / box.width : null,
            box.height > 0 && Number.isFinite(y) ? y / box.height : null, fromTwin, source);
        }
        else sl.recordAction('zoom');
      }
      return res;
    },
    isWheelZoomKey: () => page.hand.zKeyHeld,
    // (a drag paints the Fluid and the Jets, and draws where Draw is the print: draw-ui.js)
    isPainting: () => !parts.disc.isElsewhere() && parts.copies.painting(),
    onPaintStart: (at, pointerId, localXY, t, ev) => {
      const sl = parts.meters.getSkipLog();
      if (print.kind === 'draw') { if (sl) sl.recordAction('draw'); parts.copies.drawUi.onPaintStart(at, pointerId, localXY, t, ev); return; }
      if (sl) sl.recordAction('paint');
      parts.fluid.onPaintStart(at, pointerId, localXY, t);
    },
    onPaintMove: (fromPt, toPt, pointerId, localXY, t, ev) => (print.kind === 'draw' ? parts.copies.drawUi.onPaintMove(fromPt, toPt, pointerId, localXY, t, ev) : parts.fluid.onPaintMove(fromPt, toPt, pointerId, localXY, t)),
    onPaintEnd: (pointerId, wasTap, pt, unit, screenXY, ev) => (print.kind === 'draw' ? parts.copies.drawUi.onPaintEnd(pointerId, wasTap, pt, unit, screenXY, ev) : parts.fluid.onPaintEnd(pointerId, wasTap, pt, unit, screenXY)),
  });
}

export const chainGlOf = (disc) => {
  const cgl = disc && disc.getChainGL ? disc.getChainGL() : null;
  return cgl && typeof cgl.peekGL === 'function' ? cgl.peekGL() : null;
};
