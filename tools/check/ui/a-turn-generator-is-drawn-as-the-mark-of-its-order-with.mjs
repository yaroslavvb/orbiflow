import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare } from '../harness.mjs';

// Until his word of Mon 28 Dec 2026 the tails pointed the way the generator turns, whatever it does to the colors, and this section held that of every turn. The catalogue's screw n over m says how far a turn by an n-th of a round, counter-clockwise, takes the colors on (or, where it moves
// none, the time): n / gcd(n, m) tails, the mirrored mark past half of n, and none with no rise. What each screw looks like is test/marks.test.js's, and which one a place of the picture has test/tc-screw.test.js's, over every kind of surface and chart; here is the page itself.
const SURFACES = [
  // [the surface; the orders of its turn generators in the card's order (0: no turn); what is put on, and the m of each then]
  ['442', [4, 4], [['c4.1.1', [1, 1]], ['c4.3.3', [3, 3]], ['c2.1.0', [2, 0]], ['t4.1.1', [1, 1]], ['c2.1.0_t4.1.1', [2, 1]]]],
  ['632', [6, 3], [['c6.1.2', [1, 1]], ['c3.1.2', [2, 2]], ['c2.1.0', [3, 0]]]],
  ['333', [3, 3], [['c3.1.1', [1, 1]], ['c3.2.2', [2, 2]]]],
  ['2222', [2, 2, 2], [['c2.1.1.0', [1, 1, 0]]]],
  ['4*2', [0, 4], [['c4.0.1', [0, 1]]]],
  ['3333', [3, 3, 3], [['c3.1.1.1', [1, 1, 1]]]],
  ['432', [4, 3], [['c2.1.0', [2, 0]]]],
  ['4.', [4], [['c4.1', [1]], ['c4.2', [2]], ['c4.3', [3]]]],
  ['o', [0, 0], [['c2.1.0', [0, 0]]]],
];
/** How many tails the screw n over m has. */
const tailsOf = (n, m) => { let q = m ? 1 : 0; while ((q * m) % n) q++; return q; };

section('his notes of Fri 11 Dec 2026, 15:37 and 18:26 ("use the crystallographic symbol which shows the direction of rotation because I\'m doing everything cyclically"; "the four-fold rotation is just a yellow dot with a circle"), and his word of Mon 28 Dec, 12:39 ("catalog screw is fine with no coloring. However, when adding cyclic coloring, make the generator reflected with the screw"): a turn generator is drawn as the mark of its order, plain with nothing on, and in colors as the catalogue\'s screw', async () => {
  const err0 = errors.length;
  const ipad = { ...contextOf(pickDevices('ipad-chrome')[0]), colorScheme: 'dark' };
  // The card's rows, each with the pointer on it: what the overlay says it drew (tc-over.js: the mark's order, its m, how many tails, how large, and the way round that the generator goes there), how much ink is on the overlay's canvas
  // about the mark, and in how many places a circle through the middle of its tails meets it; which way the generator carries a point of the picture near the mark, by the page's own map of it (`carry`); and how many parts the mark in the row has.
  const rowsOf = async (pg) => {
    const out = [];
    const n = await pg.evaluate(() => window.orbiflow.tc().card.rev.length);   // (the set's own; the translations of a flat surface stand under them, and are no turns)
    for (let i = 0; i < n; i++) {
      await pg.hover(`.tc-gen[data-gen="${i}"] .tc-name`); await waitFrames(pg, 6);
      out.push(await pg.evaluate((i) => {
        const t = window.orbiflow.tc(), o = t.over, g = (t.card.gens || [])[i] || {}, c = document.getElementById('tc-over'), mark = o.mark;
        let ink = 0, far = 0, met = 0;
        if (mark && c && c.width) {
          const k = c.width / c.clientWidth, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, most = 3 * mark.r, at = (x, y) => 4 * (Math.round(y * k) * c.width + Math.round(x * k));
          for (let y = Math.max(0, Math.round((mark.y - most) * k)); y < Math.min(c.height, Math.round((mark.y + most) * k)); y++) for (let x = Math.max(0, Math.round((mark.x - most) * k)); x < Math.min(c.width, Math.round((mark.x + most) * k)); x++) {
            if (d[4 * (y * c.width + x) + 3] > 60) { ink++; far = Math.max(far, Math.hypot(x / k - mark.x, y / k - mark.y)); }
          }
          ink /= k * k;
          // (yellow, and not its dark edge. A gap of a pixel is none: the circle runs along a slanting edge)
          const R = mark.r * { 2: 1.6, 3: 1.6, 4: 1.35, 5: 1.3, 6: 1.3 }[mark.order], N = 720, on = Array.from({ length: N }, (_, j) => { const p = at(mark.x + R * Math.cos((2 * Math.PI * j) / N), mark.y + R * Math.sin((2 * Math.PI * j) / N)); return d[p + 3] > 200 && d[p] > 150; });
          met = on.filter((x, j) => x && ![1, 2, 3, 4, 5, 6, 7, 8].some((i) => on[(j + N - i) % N])).length;
        }
        // (a point 40 px to the right of the mark, and which way round that it is carried)
        let turned = 0;
        if (mark && window.orbiflow.tcCarry) { const q = window.orbiflow.tcCarry([[mark.x + 40, mark.y]]); if (q && q[0]) { const z = 40 * (q[0][1] - mark.y); turned = z < 0 ? 1 : z > 0 ? -1 : 0; } }
        const row = document.querySelector(`.tc-gen[data-gen="${i}"] .tc-name svg`);
        return { name: g.name, what: g.what, type: o.type, mark, ink, far, met, turned, parts: row ? row.querySelectorAll('path').length : 0 };
      }, i));
    }
    return out;
  };
  const all = [], refused = [];
  for (const [sig, orders, put] of SURFACES) {
    const { ctx, page } = await openBare(ipad, `k=${sig}&print=jets`);
    const ready = () => page.waitForFunction(() => { const fl = window.orbiflow.fluid(); return fl && fl.ready; }, null, { timeout: 20000 }).catch(() => null);
    await ready();
    await page.click('#print-tc'); await waitFrames(page, 8);
    for (const [text, screws] of [['', orders.map(() => 0)], ...put]) {
      if (text) {
        await page.evaluate((x) => window.orbiflow.tc(x), text);
        await page.waitForFunction((x) => { const t = window.orbiflow.tc(); return t.text === x && t.index > 1; }, text, { timeout: 20000 }).catch(() => refused.push(`${sig} ${text}`));
        await ready(); await waitFrames(page, 8);
      }
      const rows = await rowsOf(page);
      all.push({ sig, text, orders, rows, screws });
    }
    await ctx.close();
  }
  const each = all.flatMap((a) => a.rows.map((r, i) => ({ sig: a.sig, text: a.text, n: a.orders[i], m: a.screws[i], ...r }))), turns = each.filter((r) => r.n > 0), plain = turns.filter((r) => !r.m), screws = turns.filter((r) => r.m);
  const some = (list) => list.slice(0, 5).map((r) => `${r.sig} ${r.text} ${r.name}: ${r.type}, ${r.mark ? `${r.mark.order} over ${r.mark.m}, ${r.mark.tails} tails, sense ${r.mark.sense}` : 'no mark'}, ${Math.round(r.ink)} px of ink out to ${r.far.toFixed(0)} px, met in ${r.met} places, ${r.parts} parts in its row`).join('; ');
  const off = (list, is) => list.filter((r) => !is(r));
  /** The one that the row says, seen from its other side where the copy that is lit goes the other way round. */
  const seen = (r) => (r.mark.sense < 0 && r.m ? r.n - r.m : r.m);
  ok(refused.length === 0 && all.every((a) => a.rows.length === a.orders.length) && turns.length >= 35 && turns.every((r) => r.type === 'turn' && r.mark && r.mark.order === r.n),
    'on the plane, the hyperbolic plane, the sphere and a rosette, every turn generator of the card is drawn as the mark of its own order, with nothing on and in colors and times',
    `(${turns.length} turns on ${all.length} pictures; ${refused.length ? 'not put on: ' + refused.join(', ') : some(turns)})`);
  const bare = off(plain, (r) => r.mark.m === 0 && r.mark.tails === 0 && r.met === 0 && r.parts === 1);
  ok(plain.length >= 15 && bare.length === 0, 'where a turn changes neither the colors nor the time its mark has no tail, over the picture and in its row', `(${plain.length} of them; ${some(bare.length ? bare : plain)})`);
  const wrong = off(screws, (r) => r.mark.m === seen(r) && r.mark.tails === tailsOf(r.n, r.m) && r.parts === 2);
  ok(screws.length >= 18 && wrong.length === 0, 'and where it does it is the screw n over m that the row says, for m n-ths of the round of the colors or else of the period, with a tail for each step on the way round', `(${screws.length} of them; ${some(wrong.length ? wrong : screws)})`);
  const blind = off(screws, (r) => r.met === r.mark.tails);
  ok(blind.length === 0, 'and so many tails are there to be seen: a circle through the middle of them meets yellow as often', `(${some(blind.length ? blind : screws)})`);
  const lost = off(turns, (r) => r.ink > 0.6 * r.mark.r * r.mark.r && r.far > 1.05 * r.mark.r && r.far < 2.6 * r.mark.r && r.mark.r >= 9);
  ok(lost.length === 0, 'it is a mark to be found on a busy picture, and no more: it reaches out to two and a half times its radius at the most, and that is 9 px or more', `(${some(lost.length ? lost : turns)})`);
  const told = turns.filter((r) => r.n >= 3), other = off(told, (r) => r.turned !== 0 && r.turned === r.mark.sense);
  ok(told.length > 20 && other.length === 0, 'the way round that a mark is read by is the way that the generator turns the picture: a point beside it is carried round it that way (the page\'s own map of the generator, by which the film\'s symmetry is measured)', `(${told.length} told; ${some(other.length ? other : told)})`);
  const others = each.filter((r) => r.n === 0);
  ok(others.length >= 3 && others.every((r) => !r.mark && r.type !== 'turn'), 'a mirror and a slide have no such mark: their own line, as before', `(${others.map((r) => `${r.sig} ${r.name}: ${r.type}`).join('; ')})`);

  // The Clocks say of each scroll where it stands and which color it has: so the screw is read off the picture, by the scrolls round the lit mark. A step round it, an n-th of a round counter-clockwise, leads from each to one that is m n-ths of the round of the colors on.
  const said = [];
  for (const [sig, text, of] of [['442', 'c4.1.1', 4], ['442', 'c4.3.3', 4], ['442', 'c2.1.0', 2], ['632', 'c6.1.2', 6], ['333', 'c3.1.1', 3], ['4*2', 'c4.0.1', 4]]) {
    const { ctx, page } = await openBare(ipad, `k=${sig}&print=clocks&chart=plane&tc=${text}&paused=1`);
    await page.waitForFunction(() => { const c = window.orbiflow.clocks(); return c.on && c.index > 1 && c.at.length > 8; }, null, { timeout: 20000 }).catch(() => null);
    await page.evaluate(() => window.orbiflow.tcCard('color')); await waitFrames(page, 8);
    for (let i = 0; i < await page.locator('.tc-gen').count(); i++) {
      await page.hover(`.tc-gen[data-gen="${i}"] .tc-name`); await waitFrames(page, 6);
      said.push(await page.evaluate(({ is, of }) => {
        const { mark } = window.orbiflow.tc().over, c = window.orbiflow.clocks(), color = (s) => c.classes.find((k) => k.vi === s.vi).colour;
        if (!mark) return { is, none: true };
        const steps = [], turn = (2 * Math.PI) / mark.order;
        for (const s of c.at) {
          const dx = s.x - mark.x, dy = s.y - mark.y, x = mark.x + dx * Math.cos(turn) + dy * Math.sin(turn), y = mark.y - dx * Math.sin(turn) + dy * Math.cos(turn), to = c.at.find((q) => Math.hypot(q.x - x, q.y - y) < 1);
          if (to && Math.hypot(dx, dy) < 400) steps.push((((color(to) - color(s)) % of) + of) % of);
        }
        return { is, order: mark.order, m: mark.m, tails: mark.tails, steps: [...new Set(steps)], asked: steps.length };
      }, { is: `${sig} ${text} ${i}`, of }));
    }
    for (const r of said) r.of ??= of;
    await ctx.close();
  }
  const read = said.filter((r) => !r.none), unlike = read.filter((r) => !(r.asked >= 3 && r.steps.length === 1 && r.steps[0] * r.order === r.m * r.of));
  ok(read.length >= 9 && read.some((r) => r.m > r.order / 2) && unlike.length === 0, 'in the Clocks each scroll round a lit mark, taken a step round it counter-clockwise, comes on one that is as many colors on as the mark says', `(${read.length} marks; ${(unlike.length ? unlike : read).slice(0, 6).map((r) => JSON.stringify(r)).join(' ')})`);

  // (an assignment waits while a print is up that shows none of it, and the Scrolls show its colors alone. The card has no rows for a print then: the turn is lit from Play's list)
  const under = [];
  for (const [text, prints] of [['c4.1.1', { jets: 1, chain: 0, draw: 1 }], ['t4.1.1', { clocks: 1, scrolls: 0 }]]) {
    const { ctx, page } = await openBare(ipad, `k=442&print=jets&tc=${text}`);
    for (const [print, m] of Object.entries(prints)) {
      await page.evaluate((p) => { window.orbiflow.setPrint(p); window.orbiflow.path.open(); }, print); await waitFrames(page, 8);
      await page.hover('#path-ways [data-way^="orbit.4"]'); await page.waitForFunction(() => window.orbiflow.tc().over.mark, null, { timeout: 5000 }).catch(() => null); await waitFrames(page, 4);
      under.push({ is: `${text} under ${print}`, m, says: await page.evaluate(() => window.orbiflow.tc().over.mark?.m ?? null) });
      await page.mouse.move(5, 5); await page.evaluate(() => window.orbiflow.path.close());
    }
    await ctx.close();
  }
  ok(under.every((r) => r.says === r.m), 'lit from Play\'s list it is the same screw, and plain under a print that shows nothing of what is on', `(${under.map((r) => `${r.is}: 4 over ${r.says}`).join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 5, { id: 'sec:53d05ea759e0' });
