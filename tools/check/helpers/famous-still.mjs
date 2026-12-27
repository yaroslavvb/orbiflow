import { waitFrames } from '../harness.mjs';

/** The sheet at rest: the pointer off its boards, and what pops in standing still (a board is measured only then). */
export const famousStill = async (pg) => {
  await pg.mouse.move(1, 1);
  await pg.evaluate(() => Promise.all(document.getElementById('famous').getAnimations({ subtree: true }).map((x) => x.finished.catch(() => null))));
  // (a push of the catalog's boards is the page's own, frame by frame, and no CSS animation: across since Mon 7 Dec
  //  2026, and up to the kinds since his note of 14:29 that day. It is over when no board slides and no copy is left.)
  await pg.waitForFunction(() => { const f = window.orbiflow && window.orbiflow.famous, s = f && f.state ? f.state().slide : null; return !s || (!s.on && !s.ghosts); }, null, { timeout: 4000 }).catch(() => null);
  await waitFrames(pg, 1);
};

/**
 * The whole book, by a finger that holds its key until it is up, and lets go: his "long-click". A press alone opens the short book of three tabs since Sun
 * 20 Dec 2026 (his note of 11:43, "the single press should just give me these three, three tabs"); a mouse has its right button for the whole one.
 */
export const holdBook = async (pg) => {
  const b = await pg.locator('#famous-key').boundingBox(), cdp = await pg.context().newCDPSession(pg);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2), id: 1 }] });
  await pg.waitForFunction(() => window.orbiflow.famous.state().open, null, { timeout: 8000 }).catch(() => null);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  await pg.waitForTimeout(150);                                              // (what the finger's leaving would do, it has done)
  await famousStill(pg);
};
