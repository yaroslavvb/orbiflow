import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, open, openBare, rest } from '../harness.mjs';
import { FAMOUS } from '../../../src/famous-data.js';
import { parseSignature, makeModel, featuresOf } from '../../../src/model.js';
import { patchOf, whatOf } from '../../../src/zipword.js';
import { stepCountOf } from '../../../src/zipview.js';

// His note of Mon 28 Dec 2026, 14:43 (n-1228-144343), with a table before him in which 34 of 133 surfaces, all of them kaleidoscopes, said "no zips": "when I only have a single zip in the zip proof, I still want to
// include it." And of Sun 20 Dec, 09:27: "I opened the Star 642 and I don't see the zip-proof button." The class: every surface of the catalogue whose proof is one zip, however it comes to it (a mirror alone, a crosscap,
// the bare sphere, a rosette), and all that the page has for a zip: the key on the Surface, the switch from Unfold, the stop on the rail in the pair's colour, the count, the play, the address.
// (That none has less than one is asked in node of the whole book: test/zip.test.js. What each ends as, and its corners: test/zip-corners.test.js and the section of the zipped mirror's corners.)
section('his note of Mon 28 Dec 2026, 14:43 ("when I only have a single zip in the zip proof, I still want to include it"): a surface with a single zip has the proof like any other, a kaleidoscope too', async () => {
  const err0 = errors.length, patches = new Map(FAMOUS.entries.map((e) => [e.ascii, patchOf(featuresOf(makeModel(parseSignature(e.ascii))))])), single = [...patches].filter(([, p]) => stepCountOf(p) === 1);
  const read = (P) => P.evaluate(() => {
    const s = window.orbiflow.state(), z = window.orbiflow.zip.state(), stops = [...document.querySelectorAll('#zip-ticks > i')], key = document.getElementById('unf-open'), css = (el) => getComputedStyle(el);
    const rail = document.getElementById('zip-ticks').getBoundingClientRect(), hex = (c) => '#' + [...c.matchAll(/\d+/g)].slice(0, 3).map(([v]) => Number(v).toString(16).padStart(2, '0')).join('').toUpperCase();
    return { can: s.guest.can.zip, kind: key.dataset.kind, up: key.getAttribute('aria-pressed') === 'true' && !key.hidden, open: z.open, pos: z.pos, steps: z.steps, word: z.word, count: z.count, max: z.rail?.max, done: z.done, next: z.next, address: s.address,
      label: document.getElementById('zip-next').getAttribute('aria-label'), off: document.getElementById('zip-next').disabled, edges: (z.edges || []).map((e) => e.id), colour: z.nextDot && hex(css(document.getElementById('zip-next-dot')).backgroundColor),
      stops: stops.map((i) => ({ at: Math.round((100 * (i.getBoundingClientRect().left + i.getBoundingClientRect().width / 2 - rail.left)) / rail.width), colour: hex(css(i).backgroundColor), seen: css(i).display !== 'none' && i.getBoundingClientRect().width > 0 })) };
  });

  // ---- every surface of the catalogue with one zip: before it and after it
  const bad = [];
  {
    const { ctx, page: P } = await openBare({ viewport: { width: 1100, height: 800 }, colorScheme: 'dark' }, 'k=3333&tab=surface&gk=zip&zip=0', true, { shipped: true });
    await rest(P);
    for (const [sig, p] of single) {
      const k = encodeURIComponent(sig).replace(/%2A/g, '*');
      await P.evaluate((h) => { location.hash = h; }, `k=${k}&tab=surface&gk=zip&zip=0`);
      await P.waitForFunction((word) => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy && z.pos === 0 && z.word === word && !window.orbiflow.state().moving; }, p.words[0], { timeout: 20000 }).catch(() => null);
      await waitFrames(P, 2);
      const a = await read(P);
      await P.evaluate(() => window.orbiflow.zip.to(1)); await waitFrames(P, 2);
      const b = await read(P), [id] = p.order, z = p.zips.get(id), colour = z.color.toUpperCase(), stop = a.stops[0];
      if (!(a.can && a.kind === 'zip' && a.up && a.open && a.word === p.words[0] && a.steps === 1 && a.max === 1 && a.pos === 0 && a.count === '0 of 1' && !a.off && a.label === 'Zip ' + whatOf(z) && a.colour === colour && a.edges.filter((e) => e === id).length === 2)) bad.push(`${sig}, before its zip: ${JSON.stringify({ ...a, address: '' })}`);
      else if (!(a.stops.length === 1 && stop.seen && Math.abs(stop.at - 100) <= 1 && stop.colour === colour)) bad.push(`${sig}: the rail's stops ${JSON.stringify(a.stops)} for ${colour}`);
      else if (!(b.pos === 1 && b.done && b.count === '1 of 1' && b.next === 'again' && /(^|&)zip=1(&|$)/.test(b.address))) bad.push(`${sig}, after it: ${JSON.stringify(b)}`);
    }
    await ctx.close();
  }
  ok(bad.length === 0 && single.length > 45, 'every surface of the catalogue with a single zip has the zipper on its key, one piece with its pair in its colour, one stop on the rail in that colour, "0 of 1" and the name of what the zip makes; and zipped it is done, and the address says so', bad.length ? `${bad.length} of ${single.length}: ${bad.slice(0, 4).join('; ')}` : `(${single.length}: ${single.map(([s]) => s).join(' ')})`);

  // ---- and by his hand, on the surface that he missed it on, at his screens: the figure, Unfold, the switch, the one zip
  const hand = [], said = [];
  for (const id of ['laptop', 'ipad-chrome', 'pixel-10']) {
    const [device] = pickDevices(id), { ctx, page: P } = await open(contextOf(device), 'k=*642&tab=surface', true, true, true, { shipped: true }), press = (q) => (device.touch ? P.tap(q) : P.click(q));
    await rest(P);
    await press('#unf-open');
    const unfolds = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && u.drawn; }, null, { timeout: 30000 }).then(() => true, () => false);
    const there = await P.evaluate(() => { const b = document.getElementById('unf-kind'), r = b.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !b.hidden && r.width >= 34 && (h === b || b.contains(h)) && b.dataset.none !== '1'; });
    if (there) await press('#unf-kind');
    const zips = there && await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy; }, null, { timeout: 30000 }).then(() => true, () => false);
    const a = await read(P);
    if (zips) await press('#zip-next');
    const played = zips && await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.done && !z.busy && !z.auto; }, null, { timeout: 40000 }).then(() => true, () => false);
    const b = await read(P), marks = await P.evaluate(() => { const c = document.getElementById('zipc').getBoundingClientRect(), n = document.getElementById('zip-nav').getBoundingClientRect(); return (window.orbiflow.zip.state().marks || []).filter((m) => m.x > 6 && m.x < c.width - 6 && m.y > 6 && m.y < n.top - c.top - 6).map((m) => m.order).sort().join(); });
    said.push(`${id}: ${b.count}, corners ${marks}`);
    if (!(unfolds && there && zips && a.pos === 0 && a.steps === 1 && played && b.pos === 1 && b.next === 'again' && marks === '2,4,6')) hand.push(`${id}: Unfold ${unfolds ? 'up' : 'not up'}, the zipper on its strip ${there ? 'there' : 'missing'}, the proof ${zips ? `up at ${a.pos} of ${a.steps}` : 'not up'}, played ${played}, ${b.count}, the corners in sight ${marks || 'none'}`);
    await ctx.close();
  }
  ok(hand.length === 0, 'on ∗642, at his laptop\'s, his iPad\'s and his phone\'s size: Unfold\'s strip has the zipper, a press on it brings the proof at its one piece, and one press of the key plays its zip; the corners 2, 4 and 6 stand on the rim, clear of the strip', hand.length ? hand.join('; ') : `(${said.join('; ')})`);
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 4).join(' | '));
}, 24);
