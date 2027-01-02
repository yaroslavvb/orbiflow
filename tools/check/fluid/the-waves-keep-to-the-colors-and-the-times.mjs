import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, errors, openBare, pickPrint, state } from '../harness.mjs';
import { carriedTo, onTurnsRow } from '../helpers/turn-law.mjs';
import { EQUATION_IDS, toneOf } from '../../../src/fields.js';
import { OWN, POOL } from '../../../src/field-look.js';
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
 * by which a color is told apart into them and put together again with the two exchanged (field-look.js, mixed; and pooled, of the Pool: how much of either tint lies in its water). Of a beat, which carries every place to itself, `still` is from what it showed a
 * beat ago in the colors that it had then.
 */
async function lawOn(page, which, eq) {
  if (which === 'beat') return beatOn(page, eq);
  const box = await page.evaluate(() => { const { width, height } = document.getElementById('stage2').getBoundingClientRect(); return { width, height }; }), pts = [];
  for (let y = 24; y < box.height - 24; y += 6) for (let x = 24; x < box.width - 24; x += 6) pts.push([x, y]);
  const asked = await onTurnsRow(page, async (card, gi) => ({ card, gi, to: await carriedTo(page, pts, 40), text: await page.evaluate(() => window.orbiflow.tc().text) }), which);
  if (!asked?.to) return null;
  const { card, gi, to, text } = asked, gen = card.gens[gi], law = tcParse(text), swaps = law && law.n === 2 && gen.col === 1;
  return readLaw(page, { pts, to, tau: gen.time / card.m, back: !!gen.back, ...(swaps ? inksOf(eq) : { inks: null }) });
}
/** The two inks of a law as the equation's look has them, and for the Pool the water that they are tints of. */
const inksOf = (eq) => (eq === 'pool' ? { inks: [0, 1].map((c) => toneOf(4, true, tcInk(2, c), 2)), water: { ...POOL.dark, weight: OWN } } : { inks: [0, 1].map((c) => tcInk(2, c).a), water: null });
/** What a beat does by itself ("Coupled"): a place shows what it showed a beat ago, in the other color. */
async function beatOn(page, eq) {
  const { width, height } = await page.evaluate(() => { const b = document.getElementById('stage2').getBoundingClientRect(); return { width: b.width, height: b.height }; }), pts = [];
  for (let y = 24; y < height - 24; y += 6) for (let x = 24; x < width - 24; x += 6) pts.push([x, y]);
  return readLaw(page, { pts, to: pts, tau: 0.5, back: false, ...inksOf(eq), isBeat: true });
}
const readLaw = (page, asked) => page.evaluate(async ({ pts, to, tau, back, inks, water, isBeat }) => {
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
    // (of a color of the Pool: how much there is of either tint beside the water, which is three things that two ways out of gray tell, for the water's weight goes by that of the two, and so is found a little nearer each time; and the two exchanged)
    const light = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), stored = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055), by = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
    const inWater = (c) => {
      const { deep, pale, still, weight } = water, q = by([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]], c.map((v) => light(v / 255))).map(Math.cbrt), [L, g, b] = by([[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]], q);
      const l = Math.min(1, Math.max(0, (L - deep[0]) / (pale[0] - deep[0]))), paler = 1 - 0.65 * (l - still) ** 2, at = [g / paler, b / paler], own = [1, 2].map((k) => deep[k] + l * (pale[k] - deep[k])), [u, v] = inks.map((ink) => [ink[0] - at[0], ink[1] - at[1]]), D = u[0] * v[1] - u[1] * v[0]; let x = 0, y = 0;
      for (let i = 0, all = 0; i < 40; i++) { const r = [0, 1].map((k) => weight * (at[k] - own[k] / (1 + all * all))); x = Math.max(0, (r[0] * v[1] - r[1] * v[0]) / D); y = Math.max(0, (u[0] * r[1] - u[1] * r[0]) / D); all += 0.5 * (x + y - all); }
      const left = weight / (1 + (x + y) ** 2), now = [L, ...[0, 1].map((k) => paler * (left * own[k] + y * inks[0][k] + x * inks[1][k]) / (weight + x + y))];
      return by([[4.0767416621, -3.3077115913, 0.2309699292], [-1.2684380046, 2.6097574011, -0.3413193965], [-0.0041960863, -0.7034186147, 1.707614701]], by([[1, 0.3963377774, 0.2158037573], [1, -0.1055613458, -0.0638541728], [1, -0.0894841775, -1.291485548]], now).map((v) => v ** 3)).map((v) => 255 * stored(Math.min(1, Math.max(0, v))));
    };
    const BACK = [0.030, 0.035, 0.050], exchanged = (c) => {
      if (water) return inWater(c);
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
      const { ctx, page } = await openBare(laptop, `${hash}&print=fields&eq=${eq}&marks=0&paused=1`), came = await formed(page), r = came ? await lawOn(page, which, eq) : null, failed = await page.evaluate(() => window.orbiflow.fields().gl.failed);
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
