import { section, errors, ok, openBare, rest } from '../harness.mjs';
import { pick, contextOf } from '../../lib/devices.mjs';
import { lines, exceptionOf } from '../../../src/surface-views.js';
import { parseSignature } from '../../../src/signature.js';

// His ask of Wed 30 Dec 2026, of Jacob's ladder on oo: "if it's copies of the surface or other modification, can you add a big star both in the icon and the main visualization? Hovering over the
// star/asterisk tells the exception." The class is every surface with such a drawing: a third of them at the laptop's size with a mouse, and four at each of his touch screens.
const COVERED = [...new Set(lines().filter((l) => l.base).map((l) => l.typed))];
section('his ask of Wed 30 Dec 2026: a model that is made of copies of the surface has a star, on its icon and on the Surface, and the star tells it', async () => {
  const err0 = errors.length;
  const tour = async (device, scheme, sigs) => {
    const { ctx, page: P } = await openBare(contextOf(device, { colorScheme: scheme }), `k=${sigs[0]}&tab=surface&dec=0&theme=${scheme}`);
    const press = (q) => (device.touch ? P.tap(q) : P.click(q)), bad = [];
    const told = () => P.evaluate(() => { const s = document.getElementById('sv-star'), a = getComputedStyle(s, '::after'), r = s.getBoundingClientRect(); return { on: r.width > 0, says: a.display !== 'none' ? a.content.replace(/^"|"$/g, '') : '', top: r.width ? document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id : '', w: r.width, right: r.left - 42 + parseFloat(a.width), wide: innerWidth }; });
    for (const sig of sigs) {
      if (sig !== sigs[0]) { await P.evaluate((k) => { location.hash = `k=${k}&tab=surface&dec=0`; }, sig); await rest(P); }
      const mine = lines().filter((l) => l.base && l.typed === sig), { id, base } = mine[0], want = exceptionOf(base, parseSignature(sig));
      await P.evaluate((x) => { const v = window.orbiflow.surfaceViews; v.set('figure'); v.open(); return x; }, id); await rest(P);
      const a = await P.evaluate(() => ({ tiles: window.orbiflow.surfaceViews.state().tiles.filter((t) => t.star).map((t) => t.id), key: !!document.querySelector('#sv-key .sv-starred') })), none = await told();
      if (none.on || a.key) bad.push(`${sig}: a star on the page's own figure`);
      if (mine.some((l) => !a.tiles.includes(l.id)) || a.tiles.some((t) => !mine.some((l) => l.id === t))) bad.push(`${sig}: stars on ${a.tiles}`);
      await P.evaluate((x) => { const v = window.orbiflow.surfaceViews; v.set(x); v.close(); }, id); await rest(P);
      const b = await told(), key = await P.evaluate(() => !!document.querySelector('#sv-key .sv-starred'));
      if (!b.on || !key || b.top !== 'sv-star' || b.w < 44 || b.says) { bad.push(`${sig} ${id}: ${JSON.stringify(b)}`); continue; }
      if (device.touch) await press('#sv-star'); else await P.hover('#sv-star');
      const c = await told();
      if (c.says !== want || c.right > c.wide) bad.push(`${sig} ${id} tells: ${JSON.stringify(c)}`);
      if (device.touch) { await press('#sv-star'); if ((await told()).says) bad.push(`${sig}: a second tap leaves it`); } else await P.mouse.move(600, 500);
    }
    await ctx.close();
    return bad;
  };
  const third = COVERED.filter((_, i) => i % 3 === 0), some = ['oo', '237', '*532', '*222222'], half = Math.ceil(third.length / 2);
  const [ipad, phone, ...laptop] = await Promise.all([tour(pick('ipad-chrome')[0], 'light', some), tour(pick('pixel-10')[0], 'dark', some), tour(pick('laptop')[0], 'dark', third.slice(0, half)), tour(pick('laptop')[0], 'light', third.slice(half))]);
  ok(!laptop.flat().length, `${third.length} of the ${COVERED.length} surfaces that have such a drawing: a star on those tiles alone, on the key and beside it, and the mouse on it reads what it is`, laptop.flat().slice(0, 4).join(' | '));
  ok(!ipad.length, 'so on the iPad, by a finger', ipad.join(' | '));
  ok(!phone.length, 'so on the phone, by a finger', phone.join(' | '));
  ok(errors.length === err0, 'no page errors under it', errors.slice(err0, err0 + 4).join(' | '));
}, 14);
