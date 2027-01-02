import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, errors, openBare, pickPrint, state } from '../harness.mjs';
import { carriedTo, onTurnsRow } from '../helpers/turn-law.mjs';
import { EQUATION_IDS } from '../../../src/fields.js';
import { tcParse } from '../../../src/tc-store.js';
import { tcInk } from '../../../src/ink-palette.js';

// His ask, typed Wed 30 Dec 2026, about 21:30: "implement another layer … with some extra choices of layers using other differential equations. Differential equations that obey the color and time symmetries".
//
// The law of "Time + Color" is read off the picture as it stands on the screen: the film of the Waves is told by their clock alone, so what a generator of the card carries a place to must show what that place showed as much earlier as the
// generator costs, in the colors that it leads to; and where it turns time round, at the mirrored moment. Every equation, on the plane, where a place and its copy are drawn alike. (On every surface, for the fields and for the shaders' own
// text: tools/fields-sweep.mjs, test/fields-law.test.js.)

// (of: the equation that the card has. While the programs of another are linked the last one's picture stands, on a slow card for seconds; and a small chip that draws a laptop's whole screen takes half a minute over the Crystal)
const formed = (page) => page.waitForFunction(() => { const f = window.orbiflow.fields(); return f.on && f.gl.frames > 0 && f.gl.of === f.equation && !f.forming; }, null, { timeout: 45000, polling: 50 }).then(() => true, () => false);

/**
 * The first generator that `which` holds of: how far, of 255, the picture where it carries the places is from what the law says (`kept`), and from the same places at the same moment in the colors that they have (`still`); over three moments. `inks`: the law's two inks,
 * by which a color is told apart into them and put together again with the two exchanged (field-look.js, mixed). Of a beat, which carries every place to itself, `still` is from what it showed a beat ago in the colors that it had then.
 */
async function lawOn(page, which) {
  if (which === 'beat') return beatOn(page);
  const box = await page.evaluate(() => { const { width, height } = document.getElementById('stage2').getBoundingClientRect(); return { width, height }; }), pts = [];
  for (let y = 24; y < box.height - 24; y += 6) for (let x = 24; x < box.width - 24; x += 6) pts.push([x, y]);
  const asked = await onTurnsRow(page, async (card, gi) => ({ card, gi, to: await carriedTo(page, pts, 40), text: await page.evaluate(() => window.orbiflow.tc().text) }), which);
  if (!asked?.to) return null;
  const { card, gi, to, text } = asked, gen = card.gens[gi], law = tcParse(text), swaps = law && law.n === 2 && gen.col === 1;
  return readLaw(page, { pts, to, tau: gen.time / card.m, back: !!gen.back, inks: swaps ? [tcInk(2, 0).a, tcInk(2, 1).a] : null });
}
/** What a beat does by itself ("Coupled"): a place shows what it showed a beat ago, in the other color. */
async function beatOn(page) {
  const { width, height } = await page.evaluate(() => { const b = document.getElementById('stage2').getBoundingClientRect(); return { width: b.width, height: b.height }; }), pts = [];
  for (let y = 24; y < height - 24; y += 6) for (let x = 24; x < width - 24; x += 6) pts.push([x, y]);
  return readLaw(page, { pts, to: pts, tau: 0.5, back: false, inks: [tcInk(2, 0).a, tcInk(2, 1).a], isBeat: true });
}
const readLaw = (page, asked) => page.evaluate(async ({ pts, to, tau, back, inks, isBeat }) => {
    const f = window.orbiflow, box = document.getElementById('stage2').getBoundingClientRect(), T = f.fields().period, frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const at = async (t) => {
      f.fields().seek(((t % T) + T) % T); await frame();
      const { w, data } = f.shot(), k = w / box.width, h = data.length / 4 / w;
      // (a place by a square of three pixels a side about the place itself, and not about the pixel that is nearest to it: the lines of the Pool's light are a pixel or two wide, and half a pixel off is another picture)
      return ([x, y]) => {
        const c = [0, 0, 0], u = x * k - 0.5, v = y * k - 0.5, i0 = Math.floor(u), j0 = Math.floor(v), f = u - i0, g = v - j0;
        if (i0 < 3 || j0 < 3 || i0 > w - 5 || j0 > h - 5) return null;
        for (let j = -1; j <= 2; j++) for (let i = -1; i <= 2; i++) { const much = ((i < 0 ? 1 - f : i > 1 ? f : 1) * (j < 0 ? 1 - g : j > 1 ? g : 1)) / 9; for (let e = 0; e < 3; e++) c[e] += much * data[4 * ((j0 + j) * w + i0 + i) + e]; }
        return c;
      };
    };
    const BACK = [0.030, 0.035, 0.050], exchanged = (c) => {
      const s = c.map((v, e) => -Math.log(Math.max(0.004, (1 - v / 255) / (1 - BACK[e]))) / 1.5), [a, b] = inks, dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], aa = dot(a, a), bb = dot(b, b), ab = dot(a, b), as = dot(a, s), bs = dot(b, s), D = aa * bb - ab * ab;
      const x = Math.max(0, (bb * as - ab * bs) / D), y = Math.max(0, (aa * bs - ab * as) / D);
      return [0, 1, 2].map((e) => 255 * (1 - (1 - BACK[e]) * Math.exp(-1.5 * (y * a[e] + x * b[e]))));
    };
    let kept = 0, still = 0, n = 0;
    for (const s of [0.11, 0.43, 0.78]) {
      const now = await at(s * T), then = await at((back ? tau - s : s - tau) * T);
      pts.forEach((p, i) => {
        const there = to[i] && now(to[i]), here = then(p), same = isBeat ? here : now(p);
        if (!there || !here || !same) return;
        const want = inks ? exchanged(here) : here;
        for (let e = 0; e < 3; e++) { kept += Math.abs(there[e] - want[e]); still += Math.abs(there[e] - same[e]); n++; }
      });
    }
    return { kept: kept / Math.max(1, n), still: still / Math.max(1, n), n: n / 9 };
  }, asked);

section('the Waves (his ask of Wed 30 Dec 2026, "differential equations that obey the color and time symmetries"): in each equation a copy shows what the place it comes from showed, as much earlier as the law says, in its own color, and backwards where time turns round; and where a beat moves the colors on a place shows with each what it showed, in the next one', async () => {
  const err0 = errors.length, laptop = contextOf(pickDevices('laptop')[0]);
  for (const eq of EQUATION_IDS) {
    // (the Crystal's colors are told apart by which gem is up, not by how much of either ink there is: its law of colors stands in test/fields-law.test.js)
    for (const [what, hash, which] of [
      ['a sixth of a turn that costs half the period', 'k=632&tc=t2.1.0', (g) => g.time > 0 && !g.back],
      ['a mirror that turns time round', 'k=*442&tc=t2.r0.r0.r0', (g) => g.back],
      // (his 4∗2, of Thu 31 Dec 2026, 21:00: what the turn by a quarter makes of the translations that the card lists since)
      eq === 'crystal' ? ['a translation of 4∗2 that costs half the period', 'k=4*2&tc=t4.0.1', (g) => g.what === 'translation' && g.time === 2] : ['a translation that changes the two colors', 'k=442&tc=c2.1.0', (g) => g.what === 'translation' && g.col === 1],
      // (and a beat that moves the two colors on, by itself and over mirrors that change them too, where the one field has two sides: his word of Thu 31 Dec 2026, "also add the coupled tab")
      ...(eq === 'crystal' ? [] : [['a mirror that changes the two colors', 'k=*442&tc=c2.1.1.1', () => true], ['a beat that changes the two colors', 'k=632&tc=g0.1_c2', 'beat'], ['a beat that does, over mirrors that do', 'k=*442&tc=g0.1_c2.1.1.1', 'beat']]),
    ]) {
      const { ctx, page } = await openBare(laptop, `${hash}&print=fields&eq=${eq}&marks=0&paused=1`), came = await formed(page), r = came ? await lawOn(page, which) : null, failed = await page.evaluate(() => window.orbiflow.fields().gl.failed);
      // (a Storm lives on, and here it stands: its film is told by the clock as long as it does)
      ok(r && !failed && r.n > 1000 && r.kept < 3 && r.kept < 0.1 * r.still, `${eq}: ${what}`, r ? `(${r.kept.toFixed(1)} of 255 off, and ${r.still.toFixed(1)} from the same moment and colors, at ${r.n.toFixed(0)} places)` : `(${came ? 'the page gave no map of the generator' : 'it did not form'}${failed ? `; ${failed}` : ''})`);
      await ctx.close();
    }
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);

section('the Waves come at a press in the list of layers, every equation of the slider has a picture of its own, and an address brings it back', async () => {
  const err0 = errors.length, { ctx, page } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=3333&print=chain');
  await pickPrint(page, 'fields');
  ok(await formed(page) && (await state(page)).print === 'fields', 'a press on Waves puts them on');
  const look = () => page.evaluate(() => { const { w, data } = window.orbiflow.shot(), h = data.length / 4 / w, out = []; for (let j = 0; j < 24; j++) for (let i = 0; i < 24; i++) { const o = 4 * (Math.floor(((j + 0.5) * h) / 24) * w + Math.floor(((i + 0.5) * w) / 24)); out.push(data[o], data[o + 1], data[o + 2]); } return out; });
  const far = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length, seen = [];
  for (const eq of EQUATION_IDS) {
    await page.evaluate((id) => window.orbiflow.fieldLook({ equation: id }), eq);
    const came = await formed(page), px = await look();
    seen.push({ eq, came, px, address: (await state(page)).address });
  }
  ok(seen.every((s) => s.came), 'each forms', seen.filter((s) => !s.came).map((s) => s.eq).join());
  const near = seen.flatMap((a, i) => seen.slice(i + 1).map((b) => [a.eq, b.eq, far(a.px, b.px)])).filter(([, , d]) => d < 8);
  ok(!near.length, 'and no two of them are one picture', near.map(([a, b, d]) => `${a} and ${b}: ${d.toFixed(1)}`).join(', '));
  ok(seen.every((s, i) => (i ? s.address.includes(`eq=${s.eq}`) : !s.address.includes('eq='))), 'the address says which it is, but for the first', seen.map((s) => /eq=\w+/.exec(s.address)?.[0] ?? '-').join(' '));
  await page.reload(); await page.waitForFunction(() => !!window.orbiflow);
  ok(await formed(page) && (await page.evaluate(() => window.orbiflow.fields().equation)) === EQUATION_IDS.at(-1), 'and a reload has it again');
  await ctx.close();
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 25);
