import { contextOf, pick } from '../../lib/devices.mjs';
import { baseFor, browser, errors, ok, openBare, recordError, rest, section, waitFrames } from '../harness.mjs';

// His ask of Mon 28 Dec 2026: "go over orbiflow and add more choices of surfaces ... Make sure they look nice ... maybe the
// information card should also include this extra information. I want to find interesting homeomorphic examples of surfaces
// which are famous or have literature covering it." The donut alone has twenty of them since, and one may take half a second to make. So:
//   1. a worker makes them: the board fills with pictures, and the page's own program makes none;
//   2. a press is answered by its tile at once, and by the drawing as soon as that is there; the address says it;
//   3. a link to a drawing opens on that drawing: no picture of the page's own figure comes before it;
//   4. a rim is red where the surface has a mirror there, and not where it runs on for ever, in one and the same film;
//   5. the information card shows the same ones, tells of each, and puts one in front;
//   6. while one is being made the Surface keeps its last picture, and after the scissors the one that he had comes back (two readers' finds of the same day).
section('his ask of Mon 28 Dec 2026: a surface\'s models are made beside the page, on the board, on the card and by a link', async () => {
  const err0 = errors.length, sv = (P) => P.evaluate(() => window.orbiflow.surfaceViews.state());
  /** How much of what the Surface shows is there, and how much of that is a mirror's red. */
  const seen = (P) => P.evaluate(() => {
    const c = document.getElementById('c3'), t = document.createElement('canvas'), n = 220;
    window.orbiflow.stage.render(performance.now());
    t.width = t.height = n; const g = t.getContext('2d'); g.drawImage(c, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data; let on = 0, red = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 200) continue; on++; if (d[i] > 150 && d[i + 1] < 0.45 * d[i] && d[i + 2] < 0.45 * d[i]) red++; }
    return { on: on / (n * n), red };
  });
  for (const [id, theme] of [['laptop', 'dark'], ['ipad-chrome', 'light'], ['pixel-10', 'dark']]) {
    const device = pick(id)[0], { ctx, page: P } = await openBare(contextOf(device, { colorScheme: theme }), `k=o&tab=surface&theme=${theme}`), press = (sel) => (device.touch ? P.tap(sel) : P.click(sel));
    await rest(P);
    await press('#sv-key');
    await P.waitForFunction(() => { const s = window.orbiflow.surfaceViews.state(); return s.open && s.tiles.length > 10 && s.tiles.every((t) => t.pic); }, null, { timeout: 30000 });
    const board = await sv(P), box = await P.evaluate(() => { const r = document.getElementById('sv-board').getBoundingClientRect(); return { r: r.right, b: r.bottom, w: innerWidth, h: innerHeight, wide: document.documentElement.scrollWidth }; });
    ok(board.made.worker && !board.made.here && !board.made.failed.length, `${id}: a worker makes them, and the page none`, JSON.stringify(board.made));
    ok(box.r <= box.w && box.b <= box.h && box.wide <= box.w, `${id}: the board stands in the window`, JSON.stringify(box));
    const tile = '#sv-board .sv-tile[data-sv="coffee_mug"]';
    await P.locator(tile).scrollIntoViewIfNeeded();
    await press(tile);
    ok((await P.getAttribute(tile, 'aria-checked')) === 'true', `${id}: the tile answers the press`);
    await rest(P);
    const there = await P.evaluate(() => { const s = window.orbiflow.surfaceViews.state(), p = window.orbiflow.stage.pose; return { shown: s.shown, model: p.model, points: p.pieces[0].made?.pos.length ?? 0, address: window.orbiflow.state().address }; });
    ok(there.shown === 'coffee_mug' && there.model === 'coffee_mug' && there.points > 0 && /[&?]sv=coffee_mug/.test(there.address), `${id}: and the mug is in front`, JSON.stringify(there));
    const picture = await seen(P);
    ok(picture.on > 0.04 && picture.red === 0, `${id}: a mug is seen, with nothing red on it`, JSON.stringify(picture));
    await P.waitForFunction(() => window.orbiflow.stage.pose.pieces[0].made?.fine, null, { timeout: 20000 });
    ok(true, `${id}: then the finer mesh`);
    await ctx.close();
  }
  // a link: what every draw of the Surface was a picture of
  {
    const ctx = await browser.newContext(contextOf(pick('laptop')[0])), P = await ctx.newPage();
    P.on('pageerror', (e) => recordError({ kind: 'pageerror', message: e.message, stack: e.stack || '' }));
    await P.addInitScript(() => {
      const G = WebGL2RenderingContext.prototype, was = G.drawElements, of = (window.__of = []);
      G.drawElements = function (...a) { if (this.canvas.id === 'c3') { const m = window.orbiflow?.stage?.pose; if (m && of.at(-1) !== (m.model ?? 'the figure')) of.push(m.model ?? 'the figure'); } return was.apply(this, a); };
    });
    await P.goto(`${baseFor({ shipped: true })}#k=o***&tab=surface&sv=borromean_film`, { waitUntil: 'load' });
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state);
    await rest(P); await waitFrames(P, 4);
    const of = await P.evaluate(() => window.__of.filter((m) => m !== 'the figure').concat(window.__of.includes('the figure') ? ['the figure'] : []));
    ok(of.includes('borromean_film') && !of.includes('the figure'), 'a link to the film in the Borromean rings opens on it, with nothing before it', of.join());
    const wire = await seen(P);
    ok(wire.red > 60, 'on o∗∗∗ its wire is red: three mirrors', JSON.stringify(wire));
    await ctx.close();
  }
  {
    const { ctx, page: P } = await openBare(contextOf(pick('laptop')[0], { colorScheme: 'dark' }), 'k=oiii&tab=surface&sv=borromean_film');
    await rest(P);
    const none = await seen(P);
    ok(none.on > 0.04 && none.red === 0, 'on o∞∞∞ the same film has no red: three ends that run on for ever', JSON.stringify(none));
    // the card
    await P.click('#info-btn');
    await P.waitForFunction(() => { const a = window.orbiflow.about.state(); return a.open && a.models.length > 3 && a.pictured === a.models.length; }, null, { timeout: 30000 });
    const about = await P.evaluate(() => window.orbiflow.about.state()), list = (await sv(P)).list.map((d) => d.id);
    ok(JSON.stringify(about.models) === JSON.stringify(list), 'the card shows the ones of the board, each with its picture', `${about.models}`);
    ok(about.told.join() === 'borromean_film', 'the one in front has its story open', about.told.join());
    const costa = '.ab-modkey[data-toggle$=":costa"]';
    await P.click(costa); await waitFrames(P, 2);
    const told = await P.evaluate(() => ({ told: window.orbiflow.about.state().told, words: document.querySelector('.ab-modtold:not([hidden]) p').innerText.length }));
    ok(told.told.join() === 'costa' && told.words > 120, 'another picture opens its own in its place', JSON.stringify(told));
    await P.click('.ab-modtold:not([hidden]) .ab-show');
    await P.waitForFunction(() => window.orbiflow.surfaceViews.state().shown === 'costa', null, { timeout: 20000 });
    ok(!(await P.evaluate(() => window.orbiflow.about.state().open)), 'and its key puts it in front');
    await ctx.close();
  }
  {
    const ctx = await browser.newContext(contextOf(pick('laptop')[0], { colorScheme: 'dark' })), P = await ctx.newPage();
    P.on('pageerror', (e) => recordError({ kind: 'pageerror', message: e.message, stack: e.stack || '' }));
    // (a turn of the page that wiped the stage's canvas and drew nothing on it)
    await P.addInitScript(() => {
      const G = WebGL2RenderingContext.prototype, { clear, drawElements } = G; let wiped = false, drawn = 0; window.__blank = 0;
      G.clear = function (...a) { if (this.canvas.id === 'c3') wiped = true; return clear.apply(this, a); };
      G.drawElements = function (...a) { if (this.canvas.id === 'c3') drawn += a[1]; return drawElements.apply(this, a); };
      const turn = () => { if (wiped && !drawn) window.__blank++; wiped = false; drawn = 0; requestAnimationFrame(turn); };
      requestAnimationFrame(turn);
    });
    await P.goto(`${baseFor({ shipped: true })}#k=oo&tab=surface`, { waitUntil: 'load' });
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state);
    await rest(P);
    const front = (id) => P.waitForFunction((w) => window.orbiflow.surfaceViews.state().shown === w && window.orbiflow.stage.pose.model === w, id, { timeout: 20000 }).then(() => true, () => false);
    // (chosen with the board shut, so that nothing has been made ahead)
    const first = await P.evaluate(() => { window.__blank = 0; const v = window.orbiflow.surfaceViews; v.set('knotted_wye'); return v.state().coming; }), came = await front('knotted_wye');
    await waitFrames(P, 3);
    const blank = await P.evaluate(() => window.__blank);
    ok(first && came && blank === 0, 'while a drawing is being made the Surface keeps its last picture: no turn of the page leaves it empty', JSON.stringify({ first, came, blank }));
    // (and under Plain, where the page's own shape is bare: the emptied picture stayed there an evening longer)
    await P.evaluate(() => { location.hash = '#k=ooo&tab=surface&coat=plane'; }); await P.waitForFunction(() => window.orbiflow.state().sig === 'ooo' && window.orbiflow.state().torus !== 'coming', null, { timeout: 15000 }); await rest(P);
    const bare = await P.evaluate(() => { window.__blank = 0; const v = window.orbiflow.surfaceViews; v.set('rulpidon'); return v.state().coming; }), there = await front('rulpidon'); await waitFrames(P, 3);
    const gone = await P.evaluate(() => window.__blank);
    ok(bare && there && gone === 0, 'and so it does under Plain', JSON.stringify({ bare, there, gone }));
    await P.evaluate(() => { location.hash = '#k=oo&tab=surface&coat=print&sv=knotted_wye'; }); await front('knotted_wye'); await rest(P);
    await P.click('#dec'); await P.waitForFunction(() => window.orbiflow.state().dec, null, { timeout: 5000 }); await rest(P);
    const cut = await P.evaluate(() => window.orbiflow.surfaceViews.state().front);
    await P.click('#dec'); await P.waitForFunction(() => !window.orbiflow.state().dec, null, { timeout: 5000 });
    ok(cut !== 'knotted_wye' && (await front('knotted_wye')), 'the scissors work on the page\'s own shape, and once they are away the drawing that he had is in front again', `under the scissors: ${cut || 'the figure'}`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no page errors', errors.slice(err0, err0 + 4).map((e) => e.message || e).join(' | '));
}, 6);
