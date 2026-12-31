import { section, errors, ok } from '../harness.mjs';
import { pct } from '../helpers/pct.mjs';
import { stepped } from '../helpers/stepped.mjs';

// The home view runs, and what one press can bring was made ahead only where the page rests. So every press out of it set out cold: the canvas's
// painter stood in for the print's own for as long as that one took to be made, on a ball with bands two to eight times as wide, and then the picture
// jumped. Since Sun 27 Dec 2026 it is made while the list is open (src/page-copies.js, isNear). On a ball the canvas has the first pictures still, till the
// card's six faces are painted: there the two painters have one law for their bands (src/sphere-bands.js).
// The class: the prints of the short list, and Voronoi of the long one, on a surface of each geometry and on a ball's flat charts. The Clocks and Draw
// go on by themselves, and are left out.
// (A third word: how much a cell may change, where that is more than a twentieth of white. By a knot of Peirce's square the ball is shown so large that a
// texel of the card's six faces covers some four px: the edge of a band is soft there, and sharp on the canvas. One cell, 5.5 %.
// The square opens 1.21 times as large since Wed 30 Dec 2026: 6.1 to 6.4 %.)
const PRESSES = [
  ['*642', 'weave'], ['*642', 'quotient'], ['*642', 'chain'], ['632', 'weave'], ['632', 'quotient'],
  ['*532', 'weave'], ['*532&chart=stereo', 'weave'], ['*532&chart=stereo', 'chain'], ['*532&chart=peirce', 'weave'], ['*532&chart=peirce', 'chain', 0.07], ['532&chart=lambert', 'chain'],
];

// (A card that links its programs beside its line, a Mac's or an iPad's: the page has seen it do so on an earlier visit, src/card-programs.js. Where a program is there by the next picture, as here, it would not show.)
const knownCard = () => { localStorage.setItem('orbiflow.card', JSON.stringify({ browser: navigator.userAgent, met: ['beside'] })); };

section('another print out of the running Jets comes at once, and as it stays: its first picture is the one that its own painter has; where the list has been open for two seconds that painter has the first already, but on a ball', async () => {
  const err0 = errors.length, rows = [], said = [];
  for (const [at, print, most = 0.05] of PRESSES) {
    const isBall = at.includes('532'), open = isBall ? 2 : 120, { ctx, page } = await stepped(`k=${at}&print=jets&marks=0`, 'ipad-chrome', [knownCard]);
    const got = await page.evaluate(async ({ print, open }) => {
      const S = window.__step, K = window.__ink, f = window.orbiflow, key = document.querySelector('#print-pick'), isCard = () => !!f.disc.isGlActive?.();
      await S.pictured(); await S.frames(20);
      const { frames } = f.fluid();
      // (the arrow opens the long list)
      key.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      await S.frames(open);
      const ran = f.fluid().frames - frames, line = document.querySelector(`.print-opt[data-print="${print}"]`), there = !!line && !line.hidden;
      line?.click();
      await S.frame();
      const first = K.grab(), by = f.disc.renderPath();
      let from = 1; for (; !isCard() && from < 90; from++) await S.frame();
      await S.frames(Math.max(3, 12 - from));
      return { ran, there, by, from: isCard() ? from : Infinity, now: f.state().print, ...K.beyond(first, K.grab()) };
    }, { print, open });
    await ctx.close();
    const name = `${print} on ${at.replace('&chart=', ' in ')}`;
    if (!got.there || got.now !== print || got.ran < open) rows.push(`${name}: ${got.there ? '' : 'no such line, '}${got.now} is up, after ${got.ran} pictures of the Jets`);
    if (got.from > (isBall ? 60 : 1)) rows.push(`${name}: ${got.by} on the canvas has its first picture, and its own painter comes with number ${got.from}`);
    if (!(got.max <= most)) rows.push(`${name}: from its first picture to its own painter's ${pct(got.max)} of white in the cell at (${got.x}, ${got.y}), and ${got.over} cells above 5%`);
    said.push(`${name} ${pct(got.max)}${isBall ? ` from picture ${got.from}` : ''}`);
  }
  ok(rows.length === 0 && said.length === PRESSES.length, 'the Weave, the Quotient and Voronoi, on a hyperbolic surface, a flat one and a ball in four charts: no cell of 8 px changes by more than 5% of white between the first picture and that of the print\'s own painter (7% by a knot of Peirce\'s square)',
    rows.length ? rows.join('; ') : `(the worst cell: ${said.join(', ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 30);
