import { contextOf } from '../../lib/devices.mjs';
import { browser, errors, baseFor } from '../harness.mjs';
import { ownScreen } from './own-screen.mjs';

export async function onOwnScreen(device, hash, { hz, shipped = false, rate = '', vendor = '', first = null }) {
  const ctx = await browser.newContext(contextOf(device));
  await ctx.addInitScript(ownScreen);
  // (the engine's maker, where the page asks for it: a profile at the iPad's size is Chromium by its name)
  if (vendor) await ctx.addInitScript((v) => { Object.defineProperty(Navigator.prototype, 'vendor', { get: () => v, configurable: true }); }, vendor);
  if (first) await ctx.addInitScript(first);      // (more of the browser's own that the check plays)
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(baseFor({ shipped }) + '#' + hash, { waitUntil: 'load' });
  const P = 1000 / hz;
  const go = (o = {}) => page.evaluate((o) => window.__screen.go(o), { P, every: hz === 120 && !rate ? 2 : 1, ...o });
  await page.evaluate(async ({ P, rate }) => {
    const S = window.__screen;
    for (let i = 0; i < 900 && !(i * P > 700 && window.orbiflow && window.orbiflow.state && window.orbiflow.state().sig); i++) await S.refresh(P);
    if (rate) window.orbiflow.motion.set({ rate });
    await S.made(P);
  }, { P, rate });
  return { ctx, page, go };
}
