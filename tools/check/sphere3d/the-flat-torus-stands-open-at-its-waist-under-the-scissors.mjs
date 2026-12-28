import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, rest, state, waitFrames } from '../harness.mjs';
import { inColor, lookAt, lookedApart, stands } from '../helpers/cut-shape.mjs';
import { filmStage } from '../helpers/film-stage.mjs';

// ---- n-1227-145842: a Twist shows on the shape of the flat torus ----
// His note of Sun 27 Dec 2026, 14:58, spoken on the laptop with the scissors on: "doing the twist on the torus. There's nothing in the actual shape in the Fenchel-Nielsen cut that shows — there's nothing moving in this
// cut. So maybe follow the example of the twist of O". The donut stood whole, and in his view, the Quotient, no pixel of it changed from the one end of the slider to the other. Now the scissors open it at its waist, as
// they do a handle (src/body-torus.js): a bead stands on either rim, and while the Twist is under the hand a line goes from the one round the ring to the other.
const HIS = 'k=o&e=1.41421_0&print=quotient&marks=0&eye=-0.397_0.028_1_1.562&sv=torus&tab=surface&dec=1';

/** A slider from the one end to the other, a step to a picture: how many px of the Surface's picture each step changes, how far it takes the bead that goes farthest, css px, and by how much the page's count of pops grew. */
const slide = (page, id, steps) => page.evaluate(async ([id, steps]) => {
  const o = window.orbiflow, S = o.stage, el = document.getElementById(id), lo = Number(el.min), hi = Number(el.max), k = document.createElement('canvas'), g = k.getContext('2d', { willReadFrequently: true });
  const frames = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); }), put = (v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); };
  k.width = 640; k.height = Math.round((640 * S.canvas.height) / S.canvas.width);
  const look = () => { S.expose({ ...S.view }); g.clearRect(0, 0, k.width, k.height); g.drawImage(S.canvas, 0, 0, k.width, k.height); return { px: g.getImageData(0, 0, k.width, k.height).data, beads: S.rimBeads().map((b) => S.project(b.at)) }; };
  put(lo); await frames(12);
  const pops = o.fidelity.get().pops, changed = [], went = [];
  let was = look();
  for (let i = 1; i <= steps; i++) {
    put(lo + ((hi - lo) * i) / steps); await frames(2);
    const now = look();
    let n = 0;
    for (let q = 0; q < now.px.length; q += 4) if (Math.abs(now.px[q] - was.px[q]) + Math.abs(now.px[q + 1] - was.px[q + 1]) + Math.abs(now.px[q + 2] - was.px[q + 2]) > 24) n++;
    changed.push(n); went.push(now.beads.length === 2 && was.beads.length === 2 ? Math.max(...now.beads.map((b, j) => Math.hypot(b.x - was.beads[j].x, b.y - was.beads[j].y))) : 0);
    was = now;
  }
  el.dispatchEvent(new Event('change', { bubbles: true })); await frames(4);
  return { changed, went, pops: o.fidelity.get().pops - pops };
}, [id, steps]);
const least = (a) => Math.min(...a), most = (a) => Math.max(...a), middle = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const set = (page, tw, done) => page.evaluate(([tw, done]) => { const el = document.getElementById('tw1'); el.value = String(tw); el.dispatchEvent(new Event('input', { bubbles: true })); if (done) el.dispatchEvent(new Event('change', { bubbles: true })); }, [tw, done]);

section('his note of Sun 27 Dec 2026, 14:58 ("doing the twist on the torus ... there\'s nothing moving in this cut"): the scissors open the donut at its waist, and a Twist moves its beads and its line in every picture', async () => {
  const err0 = errors.length;
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), HIS);
    await rest(P);
    const tw = await slide(P, 'tw1', 60);
    ok(least(tw.changed) > 300 && least(tw.went) > 1 && most(tw.went) < 2.5 * middle(tw.went), 'in his view, the Twist from the one end to the other in sixty steps, each a picture: the Surface shows something else in every one, its beads go in each, and none leaps',
      `(a step changes ${least(tw.changed)} to ${most(tw.changed)} px of a picture 640 wide, and takes a bead ${least(tw.went).toFixed(1)} to ${most(tw.went).toFixed(1)} css px)`);
    ok(tw.pops === 0, '... and the page counts no pop on the way', `(${tw.pops})`);
    // (the line is there for as long as the hand is, and 0.9 s after: his note of Tue 1 Dec 2026, "it should only appear when I'm adjusting the twist")
    await P.waitForTimeout(1100); await rest(P);
    const before = (await inColor(P, 'hi')).n, lined = [];
    for (const at of [0, 0.25, 0.5]) { await set(P, at, false); await waitFrames(P, 3); lined.push(await inColor(P, 'hi')); }
    const was = new Set(lined[0].its), elsewhere = lined.map((l) => l.its.filter((q) => !was.has(q)).length / Math.max(1, l.n));
    await set(P, 0.5, true); await P.waitForTimeout(1300); await rest(P);
    const after = (await inColor(P, 'hi')).n;
    ok(before < 40 && after < 40 && lined.every((l) => l.n > 1000) && elsewhere[1] > 0.5 && elsewhere[2] > 0.5, 'a thin line goes round the ring from bead to bead while the Twist is under the hand, goes along with it, and is gone 0.9 s after', `(${before} px of its color before, ${lined.map((l) => l.n).join(', ')} at the Twists 0, 0.25 and 0.5, ${elsewhere.slice(1).map((v) => (100 * v).toFixed(0)).join(' and ')} % of them elsewhere than at 0; ${after} after)`);
    // (a Length is told by the print alone, as on a handle)
    const len = await slide(P, 'len1', 12);
    ok(most(len.went) < 0.01 && !!(await stands(P))?.names['c1-'], 'a Length leaves the shape and its beads where they are', `(${most(len.went).toFixed(3)} css px)`);
    await ctx.close();
  }
  {
    // (by its address on each of his screens, by night and by day: its two ends with their names and their colors, the number, and between the rims nothing)
    const wrong = [], said = [];
    for (const device of pickDevices('pages')) for (const theme of ['dark', 'light']) {
      const { ctx, page: P } = await openBare(contextOf(device), `k=o&e=1.41421_0.2&print=quotient&marks=0&tab=surface&dec=1&theme=${theme}`);
      await rest(P);
      const s = await stands(P), ends = ['c1-', 'c1+'].map((key) => s?.names[key]?.x), between = ends.every(Boolean) ? ends[0].map((v, j) => (v + ends[1][j]) / 2) : null, it = await P.evaluate((between) => {
        const S = window.orbiflow.stage, beads = S.rimBeads(), c = S.canvas, k = document.createElement('canvas'), g = k.getContext('2d', { willReadFrequently: true }), d = c.width / c.getBoundingClientRect().width;
        k.width = c.width; k.height = c.height; S.expose({ ...S.view }); g.drawImage(c, 0, 0);
        const all = g.getImageData(0, 0, k.width, k.height).data, at = (x) => { const q = S.project(x), i = 4 * (Math.round(q.y * d) * k.width + Math.round(q.x * d)); return [...all.slice(i, i + 4)]; };
        const port = (key) => S.deco.port(key).color.map((v) => 255 * v), off = (rgb, key) => { const w = port(key), m = Math.max(...rgb.slice(0, 3)) / Math.max(...w); return Math.max(...w.map((v, j) => Math.abs(v * m - rgb[j]))); };
        // (each bead is of the color of its own end; and what lies half way between the two rims is the page's ground, for the picture is clear there)
        return { beads: beads.length, off: beads.map((b, i) => Math.round(off(at(b.at), i ? 'c1+' : 'c1-'))), apart: beads.length === 2 ? Math.hypot(...beads[0].at.map((v, j) => v - beads[1].at[j])) : 0, gap: between ? at(between)[3] : 255 };
      }, between);
      const names = Object.keys(s?.names ?? {}).sort().join(), numbers = Object.keys(s?.numbers ?? {}).join(), fine = names === 'c1+,c1-' && numbers === 'c1' && it.beads === 2 && it.off.every((v) => v < 60) && it.apart > 0.12 * s.size && it.gap < 40;
      if (!fine) wrong.push(`${device.id} ${theme}: names ${names}, numbers ${numbers}, ${JSON.stringify(it)}`);
      said.push(`${device.id} ${theme} ${(it.apart / (s?.size ?? 1)).toFixed(2)}`);
      await ctx.close();
    }
    ok(!wrong.length && said.length === 10, 'a link with the scissors on opens it so on each of his five screens, by night and by day: both ends named, each with a bead of its own color, the number of the cut, and nothing between the rims', wrong.length ? wrong.slice(0, 4).join('; ') : `(the beads stand apart by ${said.join(', ')} of its size)`);
  }
  {
    // (by hand: it opens and closes by degrees, and is the donut that it was. In the Pebbles too, whose picture is painted for a pane of another size as the scissors come and go)
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=o&e=1.41421_0.2&print=quotient&marks=0&tab=surface');
    await rest(P); await lookAt(P, 'whole');
    const beads = () => P.evaluate(() => window.orbiflow.stage.rimBeads().length), before = await beads();
    const come = await filmStage(P, 'on'), open = await beads();
    // (a tap on either part of it means its end, as on a handle; and what is lit then is no pop. The meter looks twice in a second at what rests)
    await rest(P); await P.waitForTimeout(600);
    const pops = () => P.evaluate(() => window.orbiflow.fidelity.get().pops), had = await pops(), box = await P.locator('#c3').boundingBox(), chosen = [], lit = [(await inColor(P, 'hi')).n];
    for (const x of [0.4, 0.66]) { await P.mouse.click(box.x + x * box.width, box.y + 0.62 * box.height); await P.waitForTimeout(1200); chosen.push((await state(P)).sel.join('+')); lit.push((await inColor(P, 'hi')).n); }
    const popped = (await pops()) - had;
    ok(chosen[0] === 'c1+' && chosen[1] === 'c1++c1-' && lit[1] > lit[0] + 1000 && lit[2] > lit[1] + 1000 && popped === 0, 'a tap on either part of the donut chooses its end and lights its rim, and the page counts no pop for it', `(${chosen.join(', then ')}; ${lit.join(', ')} px of the color of what is chosen; ${popped} pops)`);
    await P.evaluate(() => window.orbiflow.choose(null)); await rest(P);
    const go = await filmStage(P, 'off');
    await rest(P); await lookAt(P, 'again');
    const other = await lookedApart(P, 'whole', 'again'), after = await beads();
    const rises = (a) => a.every((v, i) => !i || v >= a[i - 1] - 1e-9), mids = (a) => a.filter((v) => v > 0.02 && v < 0.98).length;
    ok(before === 0 && open === 2 && after === 0 && rises(come.cuffs) && rises(go.cuffs.map((v) => 1 - v)) && mids(come.cuffs) >= 1 && mids(go.cuffs) >= 1 && come.cuffs.at(-1) === 1 && go.cuffs.at(-1) === 0 && most([...come.other, ...go.other]) < 0.3,
      'pressed, the scissors open it by degrees, and close it by degrees when they are put away', `(${mids(come.cuffs)} pictures on the way there and ${mids(go.cuffs)} on the way back; the most that one picture differs from the next ${(100 * most([...come.other, ...go.other])).toFixed(0)} % of the figure)`);
    ok(other < 0.005, 'and then it is the donut that it was before them', `(${(100 * other).toFixed(2)} % of it in another color)`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 3).join(' | '));
}, 30);
