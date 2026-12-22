// page-disc.js — the pattern's engine (disc.js) as the page has it: what a tap, a drag, a turn, a pinch and a brush on the
// pattern do to the page.
//   chainGlOf(disc), finishGl(gl)   the pattern's WebGL context, and a wait until its card is through: for the meters

import { request, later } from './loop.js';
import { createDisc } from './disc.js';

export function createPageDisc({ page, parts, dom: { $ } }) {
  const print = page.print;
  return createDisc($('c2'), {
    asyncCompile: true,
    onShadersReady: () => { page.pane.dirty2 = true; request(); },
    onTap: (p, unit) => { if (!page.layout.decomposing) { if (!page.hand.goCaught) parts.play.playAt(p, unit); return; } const hit = parts.pick.hitAt(p, unit); parts.cuts.choose(hit ? parts.cuts.promote(hit) : null); },
    onPan: (from, to, batch = false, anew = false, source = 'drag') => {
      parts.meters.getSkipLog()?.recordAction(source);
      page.hand.glide = null; parts.play.handOnPlay(); parts.cuts.unslide();
      if (!page.hand.inTick) parts.loop.beforePan();
      const meter = parts.meters.getPanDrift(), sample = meter?.begin(page.view.m, parts.disc, source);
      const moved = parts.camera.movePattern(from, to, batch, anew, sample);
      if (sample) meter.finish(sample, page.view.m, parts.disc, from, to, moved !== false);
    },
    onTurn: (p, a) => {
      parts.meters.getSkipLog()?.recordAction('turn');
      page.hand.glide = null; parts.play.handOnPlay(); parts.cuts.unslide();
      if (!page.hand.inTick) parts.loop.beforePan();
      parts.camera.turnPattern(p, a);
    },
    onPanEnd: () => {
      parts.pane.settleAll();
      if (!page.hand.inTick) parts.pane.panePush(false);
      page.hand.probedSlideId = null;
      parts.fluid.setOverlayDirty(true);
      page.pane.dirty2 = true;
      request();
      later('pan.address', () => {
        const now = performance.now();
        if (parts.disc.hasHand() || parts.disc.moving() || now - page.hand.lastPanAddrAt < 350) { parts.url.touch(); return; }
        page.hand.lastPanAddrAt = now;
        parts.url.address();
      });
    },
    onMotion: () => request(),
    onReset: () => parts.places.wayHome(),
    onZoom: (factor, x, y, fromTwin = false, source, dLogZ = NaN) => {
      page.hand.glide = null; parts.cuts.unslide();
      const res = parts.camera.zoomPattern(factor, x, y, dLogZ);
      const sl = parts.meters.getSkipLog();
      if (sl) {
        if (typeof sl.recordZoom === 'function') {
          const box = parts.disc.rect();
          sl.recordZoom(page.view.patZoom, box.width > 0 && Number.isFinite(x) ? x / box.width : null,
            box.height > 0 && Number.isFinite(y) ? y / box.height : null, fromTwin, source);
        }
        else sl.recordAction('zoom');
      }
      return res;
    },
    isWheelZoomKey: () => page.hand.zKeyHeld,
    // (a drag paints the Fluid and the Jets, and draws where Draw is the print: draw-ui.js)
    isPainting: () => parts.copies.painting(),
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

const syncPx = new Uint8Array(4);
export const finishGl = (gl) => {
  if (!gl || (gl.isContextLost && gl.isContextLost())) return;
  try {
    if (typeof gl.finish === 'function') gl.finish();
    if (typeof gl.readPixels === 'function') {
      const prevFb = typeof gl.getParameter === 'function' ? gl.getParameter(gl.FRAMEBUFFER_BINDING) : null;
      if (prevFb) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, syncPx);
      if (prevFb) gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb);
    }
  } catch { /* context lost */ }
};
