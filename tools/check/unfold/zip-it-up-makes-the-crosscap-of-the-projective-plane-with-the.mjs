import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';
import { still } from '../helpers/still.mjs';
import { stillsApart } from '../helpers/stills-apart.mjs';

// His notes of Sun 13 Dec 2026, 09:06:49, and Mon 14 Dec, 10:15:35, both from the laptop, on ×, the projective plane.
// Unfold showed the crosscap being made by a motion he liked; Zip it up made the same crosscap with another one. Now
// the one zip of × is the unfolding's own film, run from the patch: the patch rounds into half a ball and tips back
// into a bowl, the bowl's rim closes twice round an oval, the oval shuts into the seam, and it rests on the Surface's
// own figure of ×. This section reads that on the page: which motion each zip has, that the picture goes on its way
// at every place of the rail, that it begins and lands with no jump, the words, and that the zipper's own motion is
// one flag away.
section('his notes of Sun 13 Dec 2026, 09:06, and Mon 14 Dec, 10:15, on × ("the unfolding animation is actually nice"; "the zip proof uses a different motion, so I want to reuse the unfolding motion; it looks nicer"): Zip it up makes the crosscap of × with the unfolding\'s own motion and rests on the Surface\'s figure; the zipper\'s own motion is a flag away', async () => {
  const err0 = errors.length, lap = contextOf(pickDevices('laptop')[0]);
  const { ctx, page: P } = await openBare(lap, 'k=x&chart=projdisc&print=clocks&marks=0&tab=surface&zip=0');
  const zs = () => P.evaluate(() => { const z = window.orbiflow.zip.state(); return { open: z.open, pos: z.pos, part: z.part, busy: z.busy, steps: z.steps, motions: z.motions, kinds: z.kinds, cap: z.cap, done: z.done, plays: z.plays, address: window.orbiflow.state().address }; });
  const ready = () => P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy; }, null, { timeout: 60000 }).catch(() => null);
  const lands = () => P.waitForFunction(() => !window.orbiflow.zip.state().busy, null, { timeout: 30000 }).catch(() => null);
  const to = async (p) => { await P.evaluate((p) => window.orbiflow.zip.to(p), p); await waitFrames(P, 6); };
  // (the picture alone, above the strip: the key that plays lies over its foot, with a ring round it, and is
  //  another key once all is zipped)
  const snap = (name) => still(P, name, '#stage3');
  const BOWL = /^First the patch is rounded into a bowl, its edges round the rim\. Two edges with matching arrows are zipped crosswise, each point to the opposite one: the rim closes twice round an oval, and the oval shuts into the seam of a crosscap\./;
  const BALL = /^First the patch is blown up into a ball with a hole, its edges round the rim\. Two edges with matching arrows are zipped crosswise, each point to the opposite one: the rim closes twice round an oval, and the oval shuts into the seam of a crosscap\./;
  await ready(); await rest(P);
  const TOP = await P.evaluate(() => { const s = document.getElementById('stage3').getBoundingClientRect(), n = document.getElementById('zip-nav').getBoundingClientRect(); return (n.top - 12 - s.top) / s.height; });
  const apart = (a, b) => stillsApart(P, a, b, TOP);
  const z0 = await zs();
  ok(z0.open && z0.pos === 0 && z0.steps === 1 && z0.kinds.join() === 'crosscap' && z0.motions.join() === 'unfold', 'on × Zip it up has one zip, the crosscap, and it is shown by the unfolding\'s motion', `(kinds ${z0.kinds.join()}; motions ${z0.motions.join()})`);

  // ---- every place of the rail is a moment of the film: half a ball, the bowl, the fold on its way, the seam drawn in
  // (its legs on the rail: round to 0.286, fold to 0.821, draw to the end)
  const places = [0.0005, 0.1, 0.2, 0.286, 0.45, 0.6, 0.75, 0.821, 0.9, 0.9995, 1], far = [], at = [], caps = [];
  await snap('p0');
  for (let k = 0; k < places.length; k++) {
    await to(places[k]);
    const z = await zs();
    at.push(z.pos); caps.push(z.cap);
    await snap('p' + (k + 1));
    far.push(await apart('p' + k, 'p' + (k + 1)));
  }
  const MID = 'p6';                                                       // (the still at 0.6, the fold on its way)
  const begin = far[0], way = far.slice(1, 9), end = far[10];
  ok(at.every((v, k) => Math.abs(v - places[k]) < 0.002) && way.every((d) => d > 0.0008), 'the rail stops anywhere on the way: the patch rounding into half a ball, the bowl tipping back, the rim closing, the seam drawn in, each a picture of its own', `(at ${at.slice(1, 9).map((v) => v.toFixed(3)).join(', ')}; the picture changed by ${way.map((d) => (100 * d).toFixed(2)).join(', ')} in a hundred)`);
  ok(caps.slice(0, 10).every((c) => BOWL.test(c)) && !/blown up into a ball/.test(caps.join(' ')), 'on its way it says what this motion does: the patch rounded into a bowl, the rim closed twice round an oval, the oval shut into the seam', `(${caps[2].slice(0, 80)}…)`);
  ok(begin < 0.0005 && end < 0.0005, 'the film begins on the flat patch as it lay, and its end is the picture it rests on: nothing jumps as it starts or as it lands (principle 7)', `(the first moment differs from the patch in ${(100 * begin).toFixed(3)} of a hundred of the picture, the last moment from the rest in ${(100 * end).toFixed(3)})`);
  await snap('rest');

  // ---- the key plays it: one press, the film's legs in order, and it lands on the same picture
  await to(0);
  const t0 = Date.now();
  await P.click('#zip-next');
  await P.mouse.move(2, 2);                                               // (off the key: what it says under a pointer is no part of the picture)
  await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.busy && z.part > 0.05; }, null, { timeout: 15000 }).catch(() => null);
  const seen = [];
  for (let i = 0; i < 4; i++) { const z = await zs(); seen.push(z.pos); if (i === 0) caps.push(z.cap); await P.waitForTimeout(450); }
  await lands(); await waitFrames(P, 3);
  const took = (Date.now() - t0) / 1000, z1 = await zs();
  await snap('played');
  const same = await apart('rest', 'played');
  ok(seen.every((v, i) => i === 0 || v > seen[i - 1] - 1e-9) && seen[3] > seen[0] + 0.1 && BOWL.test(caps[caps.length - 1]) && z1.pos === 1 && !z1.busy && z1.done && z1.plays >= 1 && took > 3 && took < 14 && same < 0.0005 && /[&]zip=1(&|$)/.test(z1.address) && BOWL.test(z1.cap) && /Nothing is left to zip\./.test(z1.cap), 'one press of Zip plays it through, saying what it does from its first moment, and it lands on the picture the rail ends on, with the address at the end', `(seen at ${seen.map((v) => v.toFixed(2)).join(', ')}; ${took.toFixed(1)} s; landed ${(100 * same).toFixed(3)} of a hundred from the rail's end; ${z1.address})`);

  // ---- the zipper's own motion, as it was, is a flag away; and back
  await P.evaluate(() => window.orbiflow.flags.set({ 'zip.unfold': false }));
  await to(0.6);
  const off = await zs();
  await snap('old');
  await to(1); await snap('oldEnd');
  const offEnd = await zs();
  await P.evaluate(() => window.orbiflow.flags.set({ 'zip.unfold': true }));
  await to(0.6); await snap('new');
  const on = await zs();
  await to(1); await snap('newEnd');
  const d = { mid: await apart('old', MID), ends: await apart('oldEnd', 'rest'), back: await apart('new', MID), backEnd: await apart('newEnd', 'rest') };
  ok(off.motions.join() === 'zip' && BALL.test(off.cap) && BALL.test(offEnd.cap) && d.mid > 0.004 && d.ends > 0.004 && on.motions.join() === 'unfold' && BOWL.test(on.cap) && d.back < 0.0005 && d.backEnd < 0.0005, 'with the flag zip.unfold off it is the zipper\'s own motion and words, as on every other surface (the ball with a hole, whose rim closes twice round an oval); on again, the film is back at the same pictures', `(off: ${off.motions.join()}, ${(100 * d.mid).toFixed(2)} and ${(100 * d.ends).toFixed(2)} of a hundred from the film's pictures; on again: ${(100 * d.back).toFixed(3)} and ${(100 * d.backEnd).toFixed(3)})`);
  await ctx.close();
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 3).join(' | '));
}, 10);
