// famous-warm.js — the catalogue's sheets are made before it is opened, a slice at a time, while the page is at rest.

import { loop, later } from './loop.js';

export function warmFamous(famous, { page, getFluid, getDisc, getPaneBridge, getPane, getPlayCtrl, getFstate, getLastActiveAt, getActiveAllPtrs }) {
  let done = false;

  /** Does anything move, is a hand on the page, or was one within the last 600 ms? */
  const isBusy = () => {
    const now = performance.now(), disc = getDisc(), pane = getPane();
    const blurNow = getPaneBridge().on && pane && pane.state().glInfo
      ? !!pane.state().glInfo.blurActive
      : !!(disc.blurInfo && disc.blurInfo().blurActive);
    const handNow = getActiveAllPtrs().size > 0 || disc.hasHand() || disc.holding() || !!page.hand.pendingSlide;
    if (getFluid().isRunning() || getFstate().keepMoving || blurNow || handNow || page.figure.phases.length > 0 || !!page.hand.glide || !!getPlayCtrl().getPlay() || disc.moving() || loop.isActive()) return true;
    return (now - Math.max(page.view.movedAt, page.hand.lastInputAt, getLastActiveAt())) < 600;
  };
  const isOver = () => done || famous.isOpen();
  /** Is no slice to be made now? Where the page is busy it is asked again a little later. */
  const notNow = () => {
    if (isOver()) return true;
    if (!isBusy()) return false;
    schedule(350);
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
