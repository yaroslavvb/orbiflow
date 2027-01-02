import { section, errors, ok } from '../harness.mjs';
import { pick } from '../../lib/devices.mjs';
import { standAt } from '../helpers/stand-at.mjs';
import { steppedByHand } from '../helpers/stepped.mjs';
import { handsOn, pairAt } from '../helpers/two-fingers.mjs';
import { twoTaps } from '../helpers/two-taps.mjs';
import { wholeHand } from '../helpers/whole-hand.mjs';

// ---- On the Pattern and on what Unfold has laid open the place under a hand stays there ("Slide it", Thu 24 Dec 2026; "Feels right", the day after). A closed figure on the Surface, and the patch of Zip it up, came nearer about their middle until Thu 31 Dec 2026, but
// under two taps (src/figure-hold.js). By the browser's own touches and wheels, at the sizes of his phone, his iPad and his laptop; what stood under the hand is looked for by the pixels round it.
/** Each with where the hand is, about there, in parts of the picture's radius. (Not at the outline of a figure: from nearer something else is seen there) */
const VIEWS = [
  ['k=ooo&tab=surface&print=quotient', [0.1, -0.25]], ['k=*532&tab=surface&print=clocks', [-0.3, 0.2]], ['k=3333&tab=surface&print=pebbles', [0.3, 0.3]], ['k=22*&tab=surface&print=quotient&dec=1', [-0.25, -0.2]],
  ['k=xx&tab=surface&print=weave', [0.3, -0.2]], ['k=3333&tab=surface&zip=0', [0.54, 0]], ['k=532&tab=surface&print=pebbles&zip=99', [0.08, -0.85]],
];
const DEVICES = ['pixel-10', 'ipad-chrome', 'laptop'], STEPS = 20, BY = 1.7;

section('two fingers on the glass and on a trackpad hold the place of a figure that is under them, as they pinch it and as they turn it, on the Surface and in Zip it up', async () => {
  const err0 = errors.length, seen = [], other = [], popped = [], smeared = [], sharp = [], home = [], hurried = [];
  for (const [n, id] of DEVICES.entries()) {
    const device = { ...pick(id)[0], ...(id === 'pixel-10' ? {} : { dpr: 1 }) }, { ctx, page } = await steppedByHand('k=3333&print=quotient&marks=0&dec=0&theme=dark', device), TURN = 0.7;
    await page.evaluate(wholeHand); await page.evaluate(twoTaps); const hand = await handsOn(page);
    for (const [i, [hash, at]] of VIEWS.entries()) {
      if ((i + n) % 3 === 2) continue;
      const zip = /zip=/.test(hash), name = `${hash.replace(/^k=/, '').replace(/&(print|tab)=/g, ' ')} at the size of ${device.name}`, stand = async () => {
        await standAt(page, `${hash.includes('dec=') ? hash : `${hash}&dec=0`}&marks=0&theme=dark`, {});
        await page.evaluate(async () => { const S = window.__step, O = window.orbiflow; if (O.state().print === 'clocks') O.clocks(1.5); await S.frames(40); await S.breathe(); await S.made(); await S.frames(6); });
      };
      await stand();
      const spot = await page.evaluate(([dx, dy]) => {
        const O = window.orbiflow, T = window.__taps, box = document.getElementById('stage3').getBoundingClientRect(), R = 0.42 * Math.min(box.width, box.height), eye = O.stage.camera(), own = O.zip.state().open ? { x: (eye.openAspect * box.height) / 2, y: box.height / 2 } : O.stage.project(eye.target);
        T.take('before'); return T.telling('before', [own.x + dx * R, own.y + dy * R]);
      }, at);
      if (!spot) { other.push(`${name}: no place that is clear`); continue; }
      // (on the patch a twist is taken out again: it stands upright)
      const turn = device.touch && !zip ? TURN : 0, zoom = () => page.evaluate(() => (window.orbiflow.zip.state().open ? window.orbiflow.zip.state().zoom : window.orbiflow.stage.view.zoom));
      const nearer = (at = async () => {}) => (device.touch ? hand.fingers((k) => pairAt(spot, 46 * BY ** k, turn * k), STEPS, { at }) : hand.trackpad(spot, Array(STEPS).fill(-Math.log(BY) / STEPS / (zip ? 0.011 : 0.012)), { at }));
      await page.evaluate(() => window.orbiflow.fidelity.reset()); const zooms = [await zoom()], roll = () => page.evaluate(() => window.orbiflow.stage.view.roll), was = await roll();
      await nearer(async (k) => { if (k >= 11 && k <= 14) zooms[k] = await zoom(); if (k === 14) await page.evaluate(() => window.__taps.take('moving')); });
      const turned = turn ? was - (await roll()) : 0, r = await page.evaluate(([spot, turn]) => { const T = window.__taps, pops = window.orbiflow.fidelity.get().events.filter((e) => !(e.dtMs > 1000)).map((e) => e.channel || e.kind); T.take('after'); return { ...T.found('before', 'after', spot, [1.35, 2.5], 13, turn), pops }; }, [spot, turned]), z = await zoom();
      const line = `${name}: ${r.off.toFixed(1)} px from the hand, ${r.by.toFixed(2)} times as large, ${r.like.toFixed(2)} like it`;
      seen.push(line); if (!(r.off <= 3 && r.like > 0.6 && z > 1.6 && z < 1.8 && (!turn || turned > 0.45))) other.push(`${line}, at ${z.toFixed(2)} times`); if (r.pops.length) popped.push(`${name}: ${r.pops}`);
      // (and home again from there, by the same hand the other way)
      if (i % 2 === n % 2) {
        if (device.touch) await hand.fingers((k) => pairAt(spot, 46 * BY ** (1.3 - 1.6 * k)), STEPS); else await hand.trackpad(spot, Array(STEPS).fill((1.2 * Math.log(BY)) / STEPS / (zip ? 0.011 : 0.012)));
        const [zoomed, x, y] = await page.evaluate(() => { const { zip, stage } = window.orbiflow, s = zip.state(); return s.open ? [s.zoom, ...(s.lean ?? [0, 0])] : [stage.view.zoom, stage.view.x, stage.view.y]; }); home.push([`${name}: ${zoomed.toFixed(3)} times, ${x.toFixed(4)}, ${y.toFixed(4)} aside`, zoomed < 1 && Math.hypot(x, y) < 1e-3]);
      }
      // (its shutter: the same again without one. A turn beside the zoom is not told by this measure)
      if (i % 3 !== n || turn) continue;
      await page.evaluate(() => window.orbiflow.motion.set({ shutter: 0 })); await stand(); await nearer(async (k) => { if (k >= 12 && k <= 14) await page.evaluate((m) => window.__taps.take(`sharp${m}`), 14 - k); }); await page.evaluate(() => window.orbiflow.motion.set({ shutter: 2 }));
      const b = await page.evaluate((a) => window.__taps.blur(...a), ['moving', ['sharp0', 'sharp1', 'sharp2'], spot, [Math.log(zooms[14] / zooms[13]), Math.log(zooms[13] / zooms[12])]]), says = `${name}: ${b.off.toFixed(2)} off the mean of ${1 + b.soft} steps, a sharp one ${b.own.toFixed(2)}`;
      smeared.push(says); if (!(b.off < 0.25 * b.own)) sharp.push(says);
    }
    // (as hands do it: a swift slide, of whose two fingers the browser tells one after the other, and a flick whose second finger lifts before the first. A turn of the picture alone takes a place round the figure's middle as it takes its px; the last finger turns the figure by some degrees as well, and that is not reckoned here)
    if (id === 'ipad-chrome') for (const hash of ['k=ooo&tab=surface&print=quotient', 'k=532&tab=surface&print=pebbles&zip=99']) {
      const stands = () => page.evaluate(() => { const O = window.orbiflow, zip = O.zip.state(), box = document.getElementById('stage3').getBoundingClientRect(), v = O.stage.view, [x, y] = zip.open ? zip.lean ?? [0, 0] : [v.x, v.y], u = 0.47 * Math.min(box.width, box.height), mid = O.stage.project(O.stage.camera().target); return { x: x * u, y: y * u, roll: v.roll, zoom: zip.open ? zip.zoom : v.zoom, mid: [box.left + mid.x, box.top + mid.y] }; });
      await standAt(page, `${hash}&dec=0&marks=0&theme=dark`, {}); const { mid } = await stands(), far = 180; await hand.fingers((k) => pairAt([mid[0] - 90 + far * k, mid[1] - 40], 75), 10, { rest: 4 }); const slid = await stands();
      hurried.push([`a slide by ${far} px ${/zip/.test(hash) ? 'over the patch' : 'over ooo'} takes it ${Math.hypot(slid.x, slid.y).toFixed(1)} px along, at ${slid.zoom.toFixed(2)} times`, Math.hypot(slid.x, slid.y) < 1 && Math.abs(slid.zoom - 1) < 0.02]); if (/zip/.test(hash)) continue;
      const v = [150, 20], at = [mid[0] + v[0], mid[1] + v[1]]; await hand.flick((k) => pairAt(at, 80, 0.9 * k), 9, 2); const is = await stands(), co = Math.cos(is.roll), si = Math.sin(is.roll), off = Math.hypot(is.x + co * v[0] + si * v[1] - v[0], is.y - si * v[0] + co * v[1] - v[1]);
      hurried.push([`a flick of a twist turns it by ${Math.round((Math.abs(is.roll) * 180) / Math.PI)} degrees, ${off.toFixed(1)} px from the fingers`, off < 30 && Math.abs(is.roll) > 1]);
    }
    await ctx.close();
  }
  ok(!other.length, 'what stood between the fingers, or under the cursor, stands there afterwards, larger, and turned with them: by the pixels round it', `(${(other.length ? other : seen).join('; ')})`);
  ok(home.length > 3 && home.every(([, is]) => is), 'made smaller again from there it stands where it stood', `(${home.map(([s]) => s).join('; ')})`);
  ok(hurried.length === 3 && hurried.every(([, is]) => is), 'a swift slide of two fingers takes nothing along, and a flick whose fingers lift one after the other keeps the place through its run', `(${hurried.map(([s]) => s).join('; ')})`);
  ok(!popped.length, 'and nothing pops, by the page\'s own meter', popped.join('; '));
  ok(smeared.length > 0 && !sharp.length, 'a picture in the middle of the way is the mean of the sharp ones that it went through: about the hand, and not about the figure\'s middle (off it, % of white)', `(${(sharp.length ? sharp : smeared).join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 45);
