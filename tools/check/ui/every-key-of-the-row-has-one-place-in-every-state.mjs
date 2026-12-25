import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, pictured, waitFrames } from '../harness.mjs';

// ---- his note of Thu 24 Dec 2026, 11:03: "When I start unfolding, the cut button disappears and is replaced by the layers. I need a better location for the cut button, so I can always
// activate it". The same fault in Orbiflow Mini at 15:10 that day, where the views came to stand in the place of the colors, made him think that Pebbles and the Quotient were tied to the band.
// The class: every key of the row under the picture (the scissors, the layers, the views, the colors, the ⓘ, in the order of his notes of Sun 13 Dec, 08:20, and Mon 14 Dec, 14:24) and the two
// on the picture (Pause, Draw), in every state that brings a key or takes one away: both tabs, Unfold on its way and at its end, Zip it up at its first step and its last, the scissors on and
// off, a print that takes no colors or has no pencil, each kind of surface; at every screen of his. A key that is not offered goes out of sight and leaves its place empty: until that day the
// layers stood on the Surface where the views had stood in the Pattern, the scissors where the colors had, and Pause went to the pencil's place under Draw, so that a press on a place he
// remembers was a press on another key.
const ROW = ['dec', 'print-pick', 'views-key', 'print-tc', 'info-btn'], ON_PICTURE = ['anim-pause', 'draw-btn'];
/** [its name, the address, how far Unfold is open, the step of Zip it up]. The surfaces that are cut are those that open so. (The Jets once: the Clocks have the same keys and are quickly drawn.) */
const STATES = [
  ['the Pattern, in the Jets', 'k=2223&print=jets'], ['the Clocks', 'k=2223&print=clocks'], ['the Quotient, which takes no colors', 'k=2223&print=quotient'], ['Draw', 'k=2223&print=draw'],
  ['the Surface', 'k=2223&print=quotient&tab=surface'], ['Unfold half open', 'k=2223&print=quotient&tab=surface', 0.5], ['Unfold at its end', 'k=2223&print=quotient&tab=surface', 1],
  ['Zip it up', 'k=2223&print=quotient&tab=surface', null, 0], ['Zip it up at its end', 'k=2223&print=quotient&tab=surface', null, 99],
  ['a kaleidoscope', 'k=*642&print=clocks'], ['a kaleidoscope, the Surface', 'k=*642&print=quotient&tab=surface'],
  ['cut, the Pattern', 'k=*2222&print=clocks'], ['cut, the Surface', 'k=*2222&print=clocks&tab=surface'], ['cut, the Surface, in Draw', 'k=*2222&print=draw&tab=surface'],
  ['a ball', 'k=432&print=clocks'], ['a frieze', 'k=22i&print=clocks'], ['a frieze, the Surface', 'k=22i&print=clocks&tab=surface'], ['a rosette', 'k=5.&print=clocks'], ['a rosette, the Surface', 'k=5.&print=clocks&tab=surface'],
  ['three handles, in the Pebbles', 'k=ooo&print=pebbles'], ['a bad orbifold', 'k=23&print=clocks'],
];

section('his note of Thu 24 Dec 2026, 11:03 ("I need a better location for the cut button, so I can always activate it"), and the same in Orbiflow Mini at 15:10: every key of the row under the picture, and Pause and Draw on it, has one place in every state of the page, and one that is not offered leaves its place empty', async () => {
  const err0 = errors.length, moved = [], taken = [], order = [], few = [], onPicture = [];
  const devices = pickDevices('all');
  let views = 0;
  for (const device of devices) {
    const { ctx, page: P } = await openBare({ ...contextOf(device), deviceScaleFactor: 1 }, STATES[0][1]);
    const go = async (hash, unf = null, zip = null) => {
      const want = Object.fromEntries(new URLSearchParams(hash));
      await P.evaluate((h) => { for (const g of ['unfold', 'zip']) if (window.orbiflow[g].state().open) window.orbiflow[g].close(); location.hash = '#' + h; }, hash);
      await P.waitForFunction((w) => { const s = window.orbiflow.state(), a = new URLSearchParams(s.address); return a.get('k') === w.k && (s.kind === 'B' || (s.print === w.print && s.main === (w.tab || 'pattern'))); }, want, { timeout: 20000 });
      if (unf !== null) { await P.evaluate((j) => window.orbiflow.unfold.open(j), unf); await P.waitForFunction((j) => { const u = window.orbiflow.unfold.state(); return u.open && Math.abs(u.j - j) < 1e-6; }, unf, { timeout: 20000 }); }
      if (zip !== null) { await P.evaluate((n) => window.orbiflow.zip.open(n), zip); await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy; }, null, { timeout: 20000 }); }
      // (the figure has put the print on, with which the layers come to the Surface; under Zip it up it wears none)
      if (want.tab && zip === null) await P.waitForFunction(() => !!document.getElementById('work').dataset.torus, null, { timeout: 15000 }).catch(() => null);
      await waitFrames(P, 2); await pictured(P);
    };
    /** Each key: whether it is seen, its place (one on the picture from the picture's corner), its width, and whether a press there is a press on it. */
    const look = () => P.evaluate(([ROW, ON_PICTURE]) => {
      const s = window.orbiflow.state(), st = document.getElementById('stage2').getBoundingClientRect(), r1 = (v) => Math.round(10 * v) / 10;
      const of = (id, on) => { const e = document.getElementById(id), b = e.getBoundingClientRect(), h = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { id, seen: e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && b.right > 0 && b.left < innerWidth, x: r1(on ? st.right - b.right : b.left), y: r1(on ? st.bottom - b.bottom : b.top), w: r1(b.width), own: !!h && !!h.closest('#' + id) }; };
      return { main: s.main, dec: s.dec, stands: [...document.querySelectorAll('.win-bar .btn-icon')].map((e) => e.id).join(' '), row: ROW.map((id) => of(id)), on: ON_PICTURE.map((id) => of(id, true)) };
    }, [ROW, ON_PICTURE]);
    const all = [];
    for (const [name, hash, unf, zip] of STATES) { await go(hash, unf, zip); all.push([name, await look()]); }
    await ctx.close();
    views += all.length;

    // (where each was seen first: across the page the same with the scissors on, and down it too but for those, with which a phone's page is laid out anew)
    const first = {}, times = {}, says = (k) => `${k.x}, ${k.y}`;
    for (const [name, g] of all) for (const k of g.row.filter((q) => q.seen)) {
      const at = `${device.id}, ${name}`, was = (first[k.id] ??= {}), here = (was[g.dec ? 'cut' : 'plain'] ??= { name, k }), any = was.plain || here;
      times[k.id] = (times[k.id] || 0) + 1; if (g.main === 'surface') times['on the Surface ' + k.id] = (times['on the Surface ' + k.id] || 0) + 1;
      if (Math.abs(k.x - any.k.x) > 1 || Math.abs(k.w - any.k.w) > 1 || Math.abs(k.y - here.k.y) > 1) moved.push(`${at}: ${k.id} at ${says(k)}, ${k.w} wide; it was at ${says(here.k)}, ${here.k.w} wide (${here.name})`);
      if (!k.own) taken.push(`${at}: a press on ${k.id} is no press on it`);
    }
    for (const [name, g] of all) for (const k of g.row.filter((q) => q.seen)) for (const id of ROW) {
      const p = id !== k.id && first[id] && first[id][g.dec ? 'cut' : 'plain'];
      if (p && Math.abs(p.k.x + p.k.w / 2 - k.x - k.w / 2) < 20 && Math.abs(p.k.y - k.y) < 20) taken.push(`${device.id}, ${name}: ${k.id} stands where ${id} stood (${p.name})`);
    }
    for (const [name, g] of all) {
      const seen = g.row.filter((k) => k.seen), scissors = g.row[0].seen;
      // (with the Pattern in front the scissors are seen only while the cutting is on: his word of Fri 4 Dec 2026, 14:18)
      if (g.stands !== ROW.join(' ') || seen.some((k, i) => i && k.x <= seen[i - 1].x + seen[i - 1].w - 1) || scissors !== (g.main === 'surface' || g.dec)) order.push(`${device.id}, ${name}: ${seen.map((k) => k.id).join(' ')} of ${g.stands}`);
    }
    // (with the Surface in front and the scissors on a wide window has the pattern in the small pane beside it, whose corner is a corner of its own)
    const spots = {};
    for (const [name, g] of all) for (const k of g.on.filter((q) => q.seen)) {
      const was = (spots[g.main + k.id] ??= { name, k }); times[k.id] = (times[k.id] || 0) + 1;
      if (Math.abs(k.x - was.k.x) > 1 || Math.abs(k.y - was.k.y) > 1 || !k.own) onPicture.push(`${device.id}, ${name}: ${k.id} ${says(k)} from the picture's corner${k.own ? '' : ', under something'}; it was ${says(was.k)} (${was.name})`);
    }
    // (and none was simply never there)
    for (const id of [...ROW, ...ON_PICTURE, 'on the Surface print-pick', 'on the Surface dec']) if (!(times[id] >= 3)) few.push(`${device.id}: ${id} seen in ${times[id] || 0} of ${all.length}`);
  }
  const list = (v) => (v.length ? `${v.length}: ${v.slice(0, 6).join('; ')}` : '');
  ok(moved.length === 0 && few.length === 0 && views === devices.length * STATES.length, 'at every screen of his the scissors, the layers, the views, the colors and the ⓘ each have one place and one width: on both tabs, at every step of Unfold and Zip it up, with the scissors on and off, under every print and on every kind of surface', list(moved) || list(few) || `(${views} views)`);
  ok(taken.length === 0, 'and a press where one of them was seen is that key or nothing, and never another: what is not offered leaves its place empty', list(taken));
  ok(order.length === 0, 'they stand in one order, the scissors, the layers, the views, the colors and the ⓘ, which is the order the Tab key goes in; the scissors are seen wherever the Surface is in front, and in the Pattern while the cutting is on', list(order));
  ok(onPicture.length === 0, 'Pause and the pencil stand at one place on the picture under every print', list(onPicture));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
