import { section, errors, ok, openBare, rest } from '../harness.mjs';
import { pick, contextOf } from '../../lib/devices.mjs';

// His yes of Tue 29 Dec 2026, asked whether the key of the models should stay in sight on the surfaces that open with the
// scissors on: "sure, it should stay visible". The class is every surface of the catalogue that opens so, and the scissors
// taken up by hand on any other.
const OPEN_CUT = ['*2222', '2*22', '22x', 'xx', '2*32', '*3333', '*22222', '*222222', '*2223', '*2225', '*2233', '23x', 'xxx', '333x', '*22*', '**xx'];
section('his yes of Tue 29 Dec 2026: the key of the models stays under the scissors, and a model\'s tile puts them away and brings it', async () => {
  const err0 = errors.length;
  const look = (P) => P.evaluate(() => {
    const o = window.orbiflow, s = o.surfaceViews.state(), k = document.getElementById('sv-key'), q = k.getBoundingClientRect();
    const top = q.width ? document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2) : null;
    // (what a press may meet, and a name of the picture, under the key)
    const under = q.width ? [...document.querySelectorAll('#stage3 button, .win-bar button, .cards button')].filter((b) => b !== k && !b.closest('#sv-board') && b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden').filter((b) => { const r = b.getBoundingClientRect(); return r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top; }).map((b) => b.id || b.className) : [];
    return { dec: o.state().dec, key: s.key && k.contains(top), under, open: s.open, front: s.front, shown: s.shown, now: s.now, first: s.list[0]?.id, marked: s.tiles.filter((x) => x.on).map((x) => x.id).join() };
  });
  const until = (P, fn, arg) => P.waitForFunction(fn, arg, { timeout: 20000 }).then(() => true, () => false);
  const tour = async (device, scheme, sigs) => {
    const { ctx, page: P } = await openBare(contextOf(device, { colorScheme: scheme }), `k=${sigs[0]}&tab=surface&theme=${scheme}`);
    const press = (q) => (device.touch ? P.tap(q) : P.click(q)), bad = [];
    for (const sig of sigs) {
      if (sig !== sigs[0]) await P.evaluate((k) => { location.hash = `k=${k}&tab=surface`; }, sig);
      await rest(P);
      const a = await look(P);
      if (!a.dec || !a.key || a.under.length) { bad.push(`${sig} opens: ${JSON.stringify(a)}`); continue; }
      await press('#sv-key');
      await until(P, () => window.orbiflow.surfaceViews.state().open);
      await rest(P);
      const b = await look(P);
      if (!b.open || !b.dec || b.marked === b.first) bad.push(`${sig} board: ${JSON.stringify(b)}`);
      await press(`#sv-board .sv-tile[data-sv="${a.first}"]`);
      if (!await until(P, (id) => window.orbiflow.surfaceViews.state().shown === id && !window.orbiflow.state().dec, a.first)) { bad.push(`${sig} tile: ${JSON.stringify(await look(P))}`); continue; }
      const c = await look(P);
      if (!c.key || c.marked !== a.first) bad.push(`${sig} model: ${JSON.stringify(c)}`);
      // (the scissors once more: their shape is in front, the key stays, and the same tile brings the model back)
      if (c.open) await P.evaluate(() => window.orbiflow.surfaceViews.close());
      await press('#dec');
      await until(P, () => window.orbiflow.state().dec); await rest(P);
      const d = await look(P);
      if (!d.key || d.front === a.first || d.now !== a.first) bad.push(`${sig} scissors: ${JSON.stringify(d)}`);
      await press('#sv-key'); await until(P, () => window.orbiflow.surfaceViews.state().open);
      await press(`#sv-board .sv-tile[data-sv="${a.first}"]`);
      if (!await until(P, (id) => window.orbiflow.surfaceViews.state().shown === id && !window.orbiflow.state().dec, a.first)) bad.push(`${sig} back: ${JSON.stringify(await look(P))}`);
      await P.evaluate(() => window.orbiflow.surfaceViews.close());
    }
    await ctx.close();
    return bad;
  };
  // (every surface at the laptop's size; two of them at each of his other screens; the pages side by side)
  const part = (n) => tour(pick('laptop')[0], n % 2 ? 'light' : 'dark', OPEN_CUT.filter((_, i) => i % 4 === n));
  const [ipad, phone, ...four] = await Promise.all([
    tour(pick('ipad-chrome')[0], 'light', ['xx', '*2222']), tour(pick('pixel-10')[0], 'dark', ['xx', '*2222']),
    part(0), part(1), part(2), part(3),
  ]);
  const laptop = four.flat();
  ok(!laptop.length, `all ${OPEN_CUT.length} surfaces that open with the scissors on: the key is there, clear of the others, and the tile puts them away for its model, twice`, laptop.slice(0, 4).join(' | '));
  ok(!ipad.length, 'so on the iPad, by a finger', ipad.join(' | '));
  ok(!phone.length, 'so on the phone, by a finger', phone.join(' | '));
  ok(errors.length === err0, 'no page errors under it', errors.slice(err0, err0 + 4).join(' | '));
}, 14);
