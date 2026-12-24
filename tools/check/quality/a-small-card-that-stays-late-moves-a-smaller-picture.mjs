import { pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok } from '../harness.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

// The telemetry of 12 to 23 Dec 2026, which he asked to be looked through on Wed 23 Dec ("Look at the fn-telemetry to see
// problems with rendering speed, drops in frames, hitches, fix the most impactful problems"): on a small card the last level
// of its class drew a picture as large as the one before it did, so a Chromebook lost three of every four pictures for as
// long as its visitor stayed. There is a fourth level now, for such a card alone (src/plan-late.js).
//   1. The Jets have .62 of the picture's size there, each way, at rest and in motion.
//   2. The prints that are no fluid have .7 of it while they move, the Clocks as long as they go, and all of it when they
//      have stood for 0.7 s. Under a finger they keep all of it: a canvas that changes its size in a drag comes up blank
//      for a frame.
//   3. The page goes there by itself where a small card's pictures come late, and on his own devices never. A small card is also
//      one in a laptop whose name is on no list, and which the page therefore holds at its first level until it is plainly late.
const UHD = 'ANGLE (Intel, Mesa Intel(R) UHD Graphics 600 (GLK 2), OpenGL ES 3.2)', ARC = 'ANGLE (Intel, Intel(R) Arc(TM) 140T GPU (16GB) (0x00007D51) Direct3D11 vs_5_0 ps_5_0, D3D11)';
const M5 = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)';

/** How wide the pane's canvases are that show something, and the level. */
const widths = (page) => page.evaluate(() => {
  const shown = [...document.querySelectorAll('#stage2 canvas')].filter((c) => c.width > 1 && c.getClientRects().length && getComputedStyle(c).visibility !== 'hidden');
  const of = (sel) => shown.filter((c) => c.matches(sel)).map((c) => c.width);
  return { fluid: of('.fluid-gl')[0] || 0, print: [...new Set(of('#c2, .chain-gl'))], tier: window.orbiflow.perf.tier().tier, moving: window.orbiflow.state().moving };
});
const step = (page, n) => page.evaluate((n) => window.__step.frames(n), n);

section('a small card that stays late is given a smaller picture to move, and gives it back at rest; his own devices are given none', async () => {
  const err0 = errors.length, [desk, ipad, pixel] = pickDevices('laptop,ipad-chrome,pixel-9');
  // (his laptop's window on a screen of one pixel to a CSS pixel, as a small laptop has)
  const small = { ...desk, dpr: 1 }, whole = small.viewport.width, off = [], said = [];
  const like = (got, want) => Math.abs(got / want - 1) < 0.01;
  let least = 0;                                                                // how wide the Jets' picture is on a small card at the lowest level

  for (const [name, hash] of [['Jets on the disc', 'k=*642&chart=disc&print=jets'], ['Jets on the globe', 'k=*222&chart=globe&print=jets']]) {
    const at = {};
    for (const tier of [2, 3]) {
      const { ctx, page } = await steppedAt(small, hash, `tier=${tier}`, true, UHD);
      await step(page, 20);
      const rest = await widths(page);
      await page.evaluate(() => window.orbiflow.goOn(true));
      await step(page, 8);
      const play = await widths(page);
      at[tier] = [rest.fluid, play.fluid];
      if (rest.tier !== tier || !play.moving) off.push(`${name}: level ${rest.tier} for ${tier}, moving ${play.moving}`);
      await ctx.close();
    }
    said.push(`${name} ${at[2].join(' and ')} px at level 2, ${at[3].join(' and ')} at 3`);
    if (!at[3].every((w, i) => like(w, 0.62 * at[2][i]))) off.push(said.at(-1));
    least ||= at[3][1];
  }
  ok(off.length === 0 && said.length === 2, 'at the lowest level the picture of the Jets has .62 of its size, at rest and under Play', (off.length ? off : said).join('; '));

  off.length = 0; said.length = 0;
  for (const [name, hash, tiers] of [
    ['Quotient on the disc', 'k=*642&chart=disc&print=quotient', [2, 3]], ['Quotient on the globe', 'k=*222&chart=globe&print=quotient', [3]],
    ['Voronoi in the plane', 'k=2222&chart=plane&print=chain', [3]], ['Clocks in the plane', 'k=632&chart=plane&print=clocks', [2, 3]],
  ]) {
    for (const tier of tiers) {
      const share = tier === 3 ? 0.7 : 1;
      const { ctx, page } = await steppedAt(small, hash, `tier=${tier}`, true, UHD), seen = [];
      const look = async (n) => { await step(page, n); seen.push(await widths(page)); };
      const isStill = await page.evaluate(() => window.orbiflow.state().print !== 'clocks');
      await look(20);                                                           // the pattern stands
      await page.evaluate(() => window.orbiflow.goOn(true));
      await look(8);                                                            // under Play
      await page.evaluate(() => { window.orbiflow.goOn(false); window.orbiflow.setPrintPaused(true); });
      await look(60);                                                           // all of it stands, for a second
      said.push(`${name} at level ${tier}: ${seen.map((s) => s.print.join(' and ')).join(', ')}`);
      const want = [isStill ? 1 : share, share, 1];
      if (!seen[1].moving || !seen.every((s, i) => s.print.length === 1 && like(s.print[0], want[i] * whole))) off.push(said.at(-1));
      await ctx.close();
    }
  }
  ok(off.length === 0 && said.length === 6, 'a print that is no fluid moves with .7 of its size at the lowest level, and is whole again when it has stood for a while; at the level above it is whole all the while', (off.length ? off : said).join('; '));

  {
    const { ctx, page } = await steppedAt(pixel, 'k=*642&chart=disc&print=quotient', 'tier=3');
    await step(page, 20);
    const a = await widths(page);
    await page.evaluate(async () => { const S = window.__step, hand = S.sway(); await S.frames(10, () => hand()); });
    const b = await widths(page);
    await ctx.close();
    ok(b.moving && b.tier === 3 && a.print.length === 1 && b.print.join() === a.print.join(), 'and under a finger it keeps its size', JSON.stringify([a, b]));
  }

  // The page's own walk, on a clock that a busy machine cannot disturb: three of every four pictures are lost at the first level, two
  // of three at the next two, and half of them at the lowest.
  off.length = 0; said.length = 0;
  for (const [name, device, hash, card, most] of [
    ['a small card, the Jets', small, 'k=*642&chart=disc&print=jets', UHD, 3], ['a small card, the Quotient', small, 'k=*642&chart=disc&print=quotient', UHD, 3],
    ['a small card that its name does not tell, the Jets', small, 'k=*642&chart=disc&print=jets', ARC, 3],
    ['his laptop', small, 'k=*642&chart=disc&print=jets', M5, 0], ['his iPad', { ...ipad, dpr: 1 }, 'k=*642&chart=disc&print=jets', 'Apple GPU', 2], ['his Pixel 9', { ...pixel, dpr: 1 }, 'k=*642&chart=disc&print=jets', 'Mali-G715', 2],
  ]) {
    const { ctx, page } = await steppedAt(device, hash, 'tier=auto', true, card);
    const walk = await page.evaluate(async () => {
      const S = window.__step, out = [];
      await S.frames(20);
      window.orbiflow.goOn(true);
      await S.frames(40);                                                       // (the meter learns the screen's beat)
      for (const from = performance.now(); performance.now() - from < 10000;) {
        const { tier } = window.orbiflow.perf.tier();
        if (!out.length || out.at(-1)[0] !== tier) out.push([tier, Math.round((performance.now() - from) / 100) / 10]);
        S.ms = [200 / 3, 50, 50, 100 / 3][tier];
        await S.frame();
      }
      return out;
    });
    const { fluid } = await widths(page);
    await ctx.close();
    said.push(`${name}: ${walk.map(([t, s]) => `level ${t} at ${s} s`).join(', ')}${fluid ? `, and the picture ${fluid} px wide` : ''}`);
    const top = Math.max(...walk.map(([t]) => t));
    if (most === 3 ? walk.at(-1)[0] !== 3 || (fluid && !like(fluid, least)) : top > most) off.push(said.at(-1));
  }
  ok(off.length === 0 && said.length === 6, 'a small card whose pictures come late is given the lowest level within ten seconds and stays there, whatever its name says; his laptop stays at the first, and his iPad and his Pixel are given nothing below the levels they had', (off.length ? off : said).join('; '));
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 30);
