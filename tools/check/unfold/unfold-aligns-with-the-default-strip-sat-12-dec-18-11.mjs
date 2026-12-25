import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, ok, open, rest, waitFrames } from '../harness.mjs';
import { apart, isSame, isUp, load, seenIn, take, to } from '../helpers/opens.mjs';

// (Until Thu 24 Dec 2026 a sheet of paper in a world of its own was measured there, along the strip of that world. Now the figure itself opens into the Pattern's own place: at the very end the
//  Pattern's canvas stands there, and a hair before it the last copy of the strip that the stage has laid. So the two pictures are held against each other)
section('Unfold aligns with the default strip (Sat 12 Dec 18:11, ∞∗ and every frieze)', async () => {
  const { EUCLID_FRIEZES } = await import(path.join(here, '..', 'src', 'euclid-rosette.js')), { defaultEuclid } = await import(path.join(here, '..', 'src', 'euclidean.js'));
  const { modelOfEuclid } = await import(path.join(here, '..', 'src', 'euclid-model.js'));
  const { ctx, page: P } = await open(contextOf(pickDevices('ipad-chrome')[0]), 'k=ii&print=quotient&tab=surface', true, true);
  for (const sig of EUCLID_FRIEZES) {
    // the strip that Unfold has laid, and the default one of the Pattern
    await load(P, `k=${encodeURIComponent(sig)}&print=quotient&tab=surface&unf=1`);
    const up = await isUp(P); await rest(P); await waitFrames(P, 3); await P.waitForTimeout(500);
    const u = await P.evaluate(() => { const s = window.orbiflow.unfold.state(); return { done: s.own && s.drawn && s.stop === 'pattern' && s.shown === s.copies && s.shown > 1, tiled: document.getElementById('work').dataset.torus === 'tiled' }; });
    await take(P, 'pattern'); await to(P, 1 - 1e-5); await take(P, 'laid');
    // (with the marks of its group the Pattern has a tint on the plane beside a strip, which is no part of it and comes up with them: euclid-draw.js, paintOpenTint)
    const d = await apart(P, 'pattern', 'laid', true);
    // and under Plain, where the strip is all that there is: which way it runs, by its own weight
    const [x, y] = modelOfEuclid(defaultEuclid(sig)).v1;
    await load(P, `k=${encodeURIComponent(sig)}&coat=plane&tab=surface&unf=1`); await isUp(P); await rest(P); await waitFrames(P, 3);
    await take(P, 'strip');
    const lies = await seenIn(P, 'strip'), turned = Math.abs(Math.sin(lies.runs - Math.atan2(y, x)));
    ok(up && u.done && u.tiled && isSame(d) && turned < 0.02 && lies.w >= 238, sig + ' unfolds onto the default strip, along it and across the whole box', `(the strip as it is laid and the Pattern\'s own are ${d.mean.toFixed(2)} of 255 apart, ${d.off.toFixed(1)} in a thousand places; it is ${lies.w} of 240 px wide, ${((180 * Math.asin(turned)) / Math.PI).toFixed(2)}° off)`);
  }
  await ctx.close();
}, 30);
