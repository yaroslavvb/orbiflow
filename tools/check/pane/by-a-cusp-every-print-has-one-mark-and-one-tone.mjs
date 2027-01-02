import path from 'node:path';
import { baseFor, browser, errors, here, ok, section } from '../harness.mjs';
import { ballAt } from '../helpers/ball-at.mjs';
import { ballEven } from '../helpers/ball-light.mjs';
import { aboutTheCusp, cuspBelow, readTheCusp } from '../helpers/by-a-cusp.mjs';
import { stepped } from '../helpers/stepped.mjs';
import { contextOf, pick } from '../../lib/devices.mjs';
import * as FRAMES from '../../lib/frames.mjs';

const { PRINTS } = await import(path.join(here, '..', 'src', 'print-kinds.js'));
const said = (r) => `${r.path}, light ${r.light.map((v) => v.toFixed(3)).join(' and ')}, ${(100 * r.tone).toFixed(0)}% of one tone`;

// ---- His note of Mon 14 Dec 2026, 22:45, of 222∞ in the Pebbles, at the laptop. The class: every surface with a point at infinity, every print, every chart. What fills the plane ended there in black half discs by night and in white ones by day, for a list of
// tiles ends somewhere; the mark of the point was another one in every painter, half of it cut off, or three times as large; and in the views that keep no angle the mirrors that run to it stopped 40 px short of it.
section('his note of Mon 14 Dec 2026, 22:45 ("around the infinity point there are two black circles, um, which look weird"): by a point at infinity every print of the page\'s list has the same mark, whole, over one tone, and the mirrors run on to it', async () => {
  const err0 = errors.length, { ctx, page } = await stepped(`${cuspBelow('23∞', 1.5)}&print=chain&marks=1&dec=0`, 'laptop', [readTheCusp]);
  const look = async (sig, deep, more) => {
    await page.evaluate(async ([hash, flows]) => { const S = window.__step; location.hash = hash; await S.breathe(); await S.frames(20); await S.pictured(); await S.frames(flows ? 30 : 12); await S.made(); }, [`${cuspBelow(sig, deep)}&dec=0&${more}`, /print=(jets|fluid|fields|waves)/.test(more)]);
    return aboutTheCusp(page);
  };
  {
    // (its dot is 11 px across on the laptop, some 100 px of white, and 43 of them beyond a round rim. On the band the rim is the pane's own edge, and it stands on that. It was 7 px, 38 and 15 until the marks were larger, Mon 28 Dec 2026, and 15, 180 and 83 for the day after)
    const bad = [], sizes = [], ask = async (sig, deep, chart, print) => { const { mark: [inside, beyond], path: by } = await look(sig, deep, `chart=${chart}&print=${print}&marks=1`), all = inside + beyond; sizes.push(all); if (!(all >= 75 && all <= 130 && (chart === 'band' || beyond >= 36 && beyond <= 57))) bad.push(`${print} on ${sig}, ${chart} (${by}): ${inside} px of it inside the rim and ${beyond} beyond`); };
    for (const print of PRINTS) await ask('23∞', 1.5, 'disc', print);
    for (const print of ['chain', 'weave', 'quotient', 'jets']) { await ask('*23∞', 1.2, 'log', print); await ask('222∞', 1.2, 'band', print); }
    ok(bad.length === 0 && sizes.length === PRINTS.length + 8, 'the mark is as large in each and whole, on the band too, whose rim is the pane\'s own edge', bad.length ? bad.join('; ') : `(${Math.min(...sizes)} to ${Math.max(...sizes)} css px of white in ${sizes.length} pictures)`);
  }
  {
    // (with the marks off: from 14 to 34 px from the point, beside 40 to 80 px from it)
    const bad = [], tell = [], ask = async (sig, more, name) => { const r = await look(sig, 1.5, `${more}&marks=0`), even = r.light[0] / Math.max(1e-4, r.light[1]); if (/quotient|pants|pebbles/.test(more)) tell.push(`${name} ${even.toFixed(2)}`); if (!(r.tone > 0.95 && (Math.abs(even - 1) < 0.08 || Math.abs(r.light[0] - r.light[1]) < 0.002))) bad.push(`${name}: ${said(r)}`); };
    for (const print of PRINTS) await ask('23∞', `chart=disc&print=${print}`, print);
    for (const print of ['quotient', 'pants', 'pebbles']) { await ask('222∞', `chart=disc&print=${print}&theme=light`, `${print} of 222∞ by day`); await ask('222∞', `chart=band&print=${print}&theme=dark`, `${print} of 222∞ in the band`); }
    ok(bad.length === 0, 'about it nothing of another tone stands in any print', bad.length ? bad.join('; ') : `(the light there beside the light farther up: ${tell.join(', ')})`);
  }
  {
    // (what the marks add to the picture, or take from it where the print is light, as the Checkerboard and the Triskele are. The Clocks and the Scrolls have the mirrors in their own picture)
    const bad = [], tell = [];
    for (const print of PRINTS) {
      const on = await look('*23∞', 1.2, `chart=log&print=${print}&marks=1`), off = await look('*23∞', 1.2, `chart=log&print=${print}&marks=0`), [near, far] = on.light.map((v, i) => v - off.light[i]); tell.push(`${print} ${(near / far).toFixed(2)}`);
      // (.80 of it with lines of 2 px, and all of it with 2.8: they stopped 40 px short of the point once)
      if (!(Math.abs(far) > 0.005 && near / far > 0.7)) bad.push(`${print} (${on.path}): ${(100 * near).toFixed(2)}% of white, and ${(100 * far).toFixed(2)} farther up`);
    }
    ok(bad.length === 0, 'in the log view, where a corner\'s mirrors are 7 px apart to the very rim, they run on to it in each: from 14 to 34 px from it they have as much light as from 40 to 80', bad.length ? bad.join('; ') : `(${tell.join(', ')})`);
  }
  await ctx.close();
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);

// ---- The first pictures of a visit are painted copy by copy on the 2D canvas, before the card has its programs, and a list of copies ends somewhere: by a cusp in a dark spot, and round infinity on Riemann's sphere in one as large as a tenth of the ball
section('the first pictures of a visit are of one tone up a cusp, and go on to infinity on Riemann\'s sphere, as those that follow do', async () => {
  const err0 = errors.length;
  /** The last picture that the 2D painter shows of an address that is opened, and the one that stands there in the end, both as `read` (in the page) tells them. */
  const visit = async (hash, read) => {
    const ctx = await browser.newContext(contextOf(pick('laptop')[0])); for (const f of [FRAMES.steppedClock, FRAMES.frameInk, FRAMES.cardLog, readTheCusp]) await ctx.addInitScript(f);
    const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(baseFor({ shipped: true }) + '#' + hash, { waitUntil: 'load' });
    let first = null, seen = 0;
    for (let i = 0; i < 70; i++) {
      const by = await page.evaluate(async () => { await window.__step.frame(); return window.orbiflow?.disc?.renderPath?.() || ''; });
      if (by === '2d') { seen++; first = await read(page); } else if (seen) break;
    }
    await page.evaluate(async () => { await window.__step.frames(40); await window.__step.made(); });
    const last = await read(page); await ctx.close();
    return { first, last };
  };
  {
    const bad = [], tell = [];
    for (const print of ['quotient', 'pants', 'pebbles']) {
      const { first, last } = await visit(`${cuspBelow('23∞', 1.5)}&chart=disc&print=${print}&marks=0&dec=0`, aboutTheCusp); if (!first) { bad.push(`${print}: no first picture by the 2D painter`); continue; }
      tell.push(`${print} ${first.light[0].toFixed(3)} and ${last.light[0].toFixed(3)}`); if (!(first.tone > 0.9 && Math.abs(first.light[0] / last.light[0] - 1) < 0.1)) bad.push(`${print}: ${said(first)}, and then ${said(last)}`);
    }
    ok(bad.length === 0, 'by the cusp of 23∞ what fills the plane has the tone from the first picture on that it has in the end', bad.length ? bad.join('; ') : `(the light there: ${tell.join(', ')})`);
  }
  {
    const bad = [], tell = [], show = (l) => l.even.map((v) => (v === null ? '·' : v.toFixed(2))).join(' ');
    for (const print of PRINTS) {
      const { first, last } = await visit(`k=*632&chart=riemann&print=${print}&marks=0&dec=0&ball=${ballAt(0.35)}`, ballEven); if (!first || last.path === '2d') continue;
      // (up to 0.03, 0.06, 0.12 and 0.25 of the ball's radius from infinity, beside the ring from there to 0.45. The rings of `ripples`, which an address alone opens, are thinner on the canvas than on the card, and so fainter all over the ball)
      tell.push(`${print} ${show(first)}`); if (!first.even.slice(0, 4).every((v) => v !== null && v / first.even[4] > 0.6 && v / first.even[4] < 1.6)) bad.push(`${print}: ${show(first)}, and then ${show(last)}`);
    }
    ok(bad.length === 0 && tell.length > 5, 'round infinity on the ball of ∗632 every print has the light that it has about it, from the first picture on', bad.length ? bad.join('; ') : `(in rings round infinity, of the whole ball's: ${tell.join('; ')})`);
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
