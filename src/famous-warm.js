// famous-warm.js — the catalogue's sheets are made before it is opened, a slice at a time, while the page is at rest.

import { requestBeat } from './ahead.js';
import { loop, later } from './loop.js';
import { lastExposed } from './pane-report.js';

export function warmFamous(famous, { page, parts, activeAllPtrs }) {
  let done = false;

  /** Does anything move, is a hand on the page, or was one within the last 600 ms? */
  const isBusy = () => {
    const now = performance.now(), { disc, pane: { on: paneOn, pane } } = parts, blurNow = lastExposed(paneOn, pane, disc);
    const handNow = activeAllPtrs.size > 0 || disc.hasHand() || disc.holding() || !!page.hand.pendingSlide;
    if (parts.fluid.isRunning() || parts.loop.fstate.keepMoving || blurNow || handNow || page.figure.phases.length > 0 || !!page.hand.glide || !!parts.play.getPlay() || disc.moving() || loop.isActive()) return true;
    return (now - Math.max(page.view.movedAt, page.hand.lastInputAt, parts.meters.getLastActiveAt())) < 600;
  };
  const isOver = () => done || famous.isOpen();
  /** Is no slice to be made now? Where the page is busy it is asked again a little later; where it has fallen asleep so, after its first frame, with no timer. */
  const notNow = () => {
    if (isOver()) return true;
    if (!isBusy()) return false;
    if (loop.isPaused()) requestBeat(() => schedule(350)); else schedule(350);
    return true;
  };
  const enqueue = () => {
    if (notNow()) return;
    later('famous.warm', () => {
      if (notNow()) return;
      if (famous.warmStep()) done = true; else schedule(0);
    }, 1.2);
  };
  function schedule(delayMs) {
    if (isOver()) return;
    if (delayMs > 0) setTimeout(() => schedule(0), delayMs);
    else if (typeof requestIdleCallback === 'function') requestIdleCallback(enqueue, { timeout: 250 });
    else setTimeout(enqueue, 16);
  }
  schedule(650);
}
