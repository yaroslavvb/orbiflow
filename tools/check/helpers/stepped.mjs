import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import * as FRAMES from '../../lib/frames.mjs';
import { browser, errors, baseFor } from '../harness.mjs';

// ---- The page read frame by frame (tools/lib/frames.mjs): its clock stands until the check turns it, 1/60 s a frame,
// so a stroke or a pinch gives the same pictures on every run, whatever else the machine does.
// (`first`: more to be given to the page before its own scripts;  device: its name, or the device itself, with another number of pixels to a CSS px)
export const stepped = async (hash, device = 'pixel-10', first = []) => {
  const ctx = await browser.newContext(contextOf(typeof device === 'string' ? pickDevices(device)[0] : device));
  for (const f of [FRAMES.steppedClock, FRAMES.frameInk, FRAMES.cardLog, ...first]) await ctx.addInitScript(f);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(baseFor({ shipped: true }) + '#' + hash, { waitUntil: 'load' });
  await page.evaluate(FRAMES.frameDrives);
  // (the Clocks turn by themselves: they are held at one time, so that what changes is the zoom's or the hand's)
  await page.evaluate(async () => { const S = window.__step; await S.frames(150); await S.breathe(); await S.made(); if (window.orbiflow.state().print === 'clocks') { window.orbiflow.clocks(1.5); await S.frames(30); } });
  return { ctx, page };
};
/** The same for a hand that the check makes: an event tells the page's time, not the machine's, for a hand's speed is reckoned by its events' own times. */
export const steppedByHand = (hash, device) => stepped(hash, device, [() => { Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get: () => window.__step.now() }); }]);
