import { contextOf } from '../../lib/devices.mjs';
import { steppedInit } from '../../lib/stepped-page.mjs';
import { base, browser, errors } from '../harness.mjs';

/**
 * A page at a device's size on a clock of its own (tools/lib/stepped-page.mjs): frame after frame a sixtieth of a second,
 * however busy this machine is. It takes the device for what it is (the iPad a tablet with an Apple card), so it has that
 * device's qualities; `query` pins one of them (tier=0) or turns a part off (opt=…:0); `card` is another name for the card.
 */
export const steppedAt = async (device, hash, query, alike = true, card = null) => {
  const ctx = await browser.newContext({ ...contextOf(device), serviceWorkers: 'block' }), ipad = device.id.startsWith('ipad');
  await ctx.addInitScript(steppedInit, { card: card ?? (ipad ? 'Apple GPU' : device.id.startsWith('pixel-9') ? 'Mali-G715' : ''), ipad, alike });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}${base.includes('?') ? '&' : '?'}${query}#${hash}`, { waitUntil: 'load' });
  return { ctx, page };
};
