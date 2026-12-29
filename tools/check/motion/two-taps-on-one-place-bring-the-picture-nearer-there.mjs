import { section, errors, ok } from '../harness.mjs';
import { pick } from '../../lib/devices.mjs';
import { standAt } from '../helpers/stand-at.mjs';
import { steppedByHand } from '../helpers/stepped.mjs';
import { tapTwice, twoTaps } from '../helpers/two-taps.mjs';
import { wholeHand } from '../helpers/whole-hand.mjs';

// ---- his note of Mon 28 Dec 2026, 18:19: "Double tap in the view should zoom in, so implement the zoom-in in the mobile view … maybe the double-click also. I should be able to, like, double-tap and zoom into the pattern." (src/two-taps.js)
// The browser's own touches and clicks, at the sizes of his phone, his iPad and his laptop, over the kinds of surface, their charts and prints, his own view first; and on what the Surface shows. What stood under the finger is looked for in the
// picture of afterwards by its pixels.
const HIS = 'k=*442&chart=inverted&print=jets&v=-2_0_0&ball=-0.9999999_-0.0000038_0.0004461_0.0001885&z=1.751&pan=-0.2133567_-0.0049849';
/** Each with where the finger goes, about there, in parts of the picture's radius. (On a figure not at its outline: twice as large it is seen from half as far, and what lies behind goes otherwise there than what lies before.) */
const VIEWS = [
  [HIS, [0.45, -0.4]], ['k=3333&chart=disc&print=quotient', [0.4, -0.3]], ['k=*642&chart=klein&print=clocks', [-0.4, 0.3]], ['k=632&chart=plane&print=jets', [0.4, 0.3]], ['k=22i&chart=ring&print=weave', [0.55, -0.35]],
  ['k=*532&chart=globe&print=pebbles', [0.35, 0.35]], ['k=532&chart=stereo&print=commas', [-0.4, -0.3]], ['k=23i&chart=band&print=quotient', [0.3, 0.2]], ['k=442&chart=plane&print=kagome', [-0.3, 0.4]],
  ['k=ooo&tab=surface&print=quotient', [0.1, -0.25]], ['k=*532&tab=surface&print=clocks', [-0.3, 0.2]], ['k=3333&tab=surface&print=quotient&unf=0.8', [0.4, 0.3]], ['k=3333&tab=surface&zip=0', [0.35, -0.2]],
];
const DEVICES = ['pixel-10', 'ipad-chrome', 'laptop'], TAKES = 18;

section('two taps on one place bring the picture nearer there, twice as large, by a finger and by a mouse, on his three screens ("I should be able to, like, double-tap and zoom into the pattern")', async () => {
  const err0 = errors.length, seen = [], other = [], uneven = [], popped = [], own = [], sharp = [], smeared = [];
  for (const [n, id] of DEVICES.entries()) {
    // (a pixel to a CSS px on the two large ones: a quarter of the time, and the same places)
    const device = { ...pick(id)[0], ...(id === 'pixel-10' ? {} : { dpr: 1 }) }, { ctx, page } = await steppedByHand('k=3333&print=quotient&marks=0&dec=0&theme=dark', device);
    await page.evaluate(wholeHand); await page.evaluate(twoTaps);
    for (const [i, [hash, at]] of VIEWS.entries()) {
      // (his own view on all three, and each of the others on two of them)
      if (i && (i - n + 3) % 3 === 2) continue;
      const name = `${hash.replace(/&(v|ball|z|pan)=[^&]*/g, '').replace(/^k=/, '').replace(/&(chart|print|tab)=/g, ' ')} at the size of ${device.name}`, z = Number((hash.match(/&z=([\d.]+)/) || [])[1] || 1);
      // (twice as large it is seen from half as far, and what stands before the middle of a figure grows by more; where the page turns a ball to keep the place, or bends the plane into a disc, a small part of the picture grows by less)
      const sizes = /tab=surface/.test(hash) && !/unf=/.test(hash) ? [1.9, 2.7] : [1.25, 2.1];
      const stand = async () => {
        await standAt(page, `${hash}&marks=0&dec=0&theme=dark`, { zoom: z });
        await page.evaluate(async () => { const S = window.__step, O = window.orbiflow, p = O.state().print; if (p === 'clocks') O.clocks(1.5); if (p === 'jets') { O.setPrintPaused(false); await S.pictured(); await S.frames(40); O.setPrintPaused(true); } await S.frames(30); await S.breathe(); await S.made(); await S.frames(6); });
      };
      await stand();
      const spot = await page.evaluate(([dx, dy]) => {
        const O = window.orbiflow, T = window.__taps, surface = O.state().main === 'surface', box = document.getElementById(surface ? 'stage3' : 'stage2').getBoundingClientRect(), D = O.disc, R = Math.min(surface ? Infinity : D.Rpx(), 0.42 * Math.min(box.width, box.height));
        const own = surface && !O.unfold.state().open && O.stage.project(O.stage.camera().target), [mx, my] = own ? [own.x, own.y] : surface ? [box.width / 2, box.height / 2] : [D.cx(), D.cy()];
        T.take('before'); return T.telling('before', [mx + dx * R, my + dy * R]);
      }, at);
      if (!spot) { other.push(`${name}: no place that is clear`); continue; }
      const goes = async (says) => {
        await page.evaluate(() => window.orbiflow.fidelity.reset()); await tapTwice(page, spot, device.touch);
        return page.evaluate(async ([says, zip]) => {
          const O = window.orbiflow, T = window.__taps, zooms = [T.zoom()];
          await T.go(40, (i) => { zooms.push(T.zoom()); if (says === 'moving' ? i === 8 : i >= 6 && i <= 8) T.take(says === 'moving' ? 'moving' : `sharp${8 - i}`); return i > 25 && !zip ? zooms.at(-1) !== zooms.at(-2) : undefined; });
          // (on a clock that is stepped the card's word on a picture at rest comes late, and the first of any zoom, by a pinch and a wheel too, may be held against one of seconds before, whose light is the same to half a percent)
          return { zooms, pops: O.fidelity.get().events.filter((e) => !(e.dtMs > 1000)).map((e) => e.channel || e.kind), scale: window.visualViewport.scale, chosen: String(window.getSelection()).length, down: window.scrollY };
        }, [says, /zip=/.test(hash)]);
      };
      const { zooms, pops, scale, chosen, down } = await goes('moving'), r = await page.evaluate(([spot, sizes]) => { const T = window.__taps; T.take('after'); return T.found('before', 'after', spot, sizes); }, [spot, sizes]);
      const steps = zooms.slice(1).map((v, k) => Math.log(v / zooms[k])), n1 = steps.filter((s) => Math.abs(s) > 1e-9).length, line = `${name}: ${r.off.toFixed(1)} px from the finger, ${r.by.toFixed(2)} times as large, ${r.like.toFixed(2)} like it`;
      seen.push(line); if (!(r.off <= 2 && r.like > 0.7)) other.push(line);
      if (!/zip=/.test(hash) && !(Math.abs(zooms.at(-1) / zooms[0] - 2) < 1e-6 && n1 >= TAKES - 1 && n1 <= TAKES + 1 && Math.min(...steps) > -1e-9 && Math.max(...steps) < 0.075)) uneven.push(`${name}: ${(zooms.at(-1) / zooms[0]).toFixed(3)} times in ${n1} pictures, the most ${Math.max(...steps).toFixed(3)} in one`);
      if (pops.length) popped.push(`${name}: ${pops}`);
      if (scale !== 1 || chosen || down) own.push(`${name}: the page is ${scale} times as large, ${chosen} signs are chosen, and it stands ${down} px down`);
      // (its shutter: the same again without one, from where it stood. Each view on one of the screens, but for the Jets, which are others by then: a zoom of theirs is asked about in a-zoom-is-exposed-about-the-place-under-the-hand.mjs)
      if (i % 3 !== n || /jets/.test(hash)) continue;
      await page.evaluate(() => window.orbiflow.motion.set({ shutter: 0 })); await stand();
      const again = await goes('sharp'), f = [8, 7].map((k) => Math.log(again.zooms[k + 1] / again.zooms[k])); await page.evaluate(() => window.orbiflow.motion.set({ shutter: 2 }));
      const b = await page.evaluate((a) => window.__taps.blur(...a), ['moving', ['sharp0', 'sharp1', 'sharp2'], spot, /zip=/.test(hash) ? [0.0575, 0.0561] : f]), says = `${name}: ${b.off.toFixed(2)} off the mean of ${1 + b.soft} steps, a sharp one ${b.own.toFixed(2)}`;
      smeared.push(says); if (!(b.off < 0.3 * b.own)) sharp.push(says);
    }
    await ctx.close();
  }
  ok(!other.length, 'what stood under the finger stands there afterwards, larger: by the pixels round it', `(${(other.length ? other : seen).join('; ')})`);
  ok(!uneven.length, 'twice as large, in a third of a second, evenly', uneven.join('; '));
  ok(!popped.length, 'and nothing pops, by the page\'s own meter', popped.join('; '));
  ok(!sharp.length, 'a picture in the middle of the way is the mean of the sharp ones that it went through (off it, % of white)', `(${(sharp.length ? sharp : smeared).join('; ')})`);
  ok(!own.length, 'the browser does nothing of its own with them: no zoom of the page, no word chosen, no scroll', own.join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
