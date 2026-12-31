import { section, errors, ok, openBare, rest, waitFrames, pickPrint, checkedPrint } from '../harness.mjs';
import { pick, contextOf } from '../../lib/devices.mjs';
import { boxOf } from '../helpers/opens.mjs';
import { endPlaces, seamsOf } from '../helpers/sewn-places.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

// His notes of Tue 22 Dec 2026. 12:23, of o*333: "I'm looking at the O*333 orbifold, and I don't see the pattern, uh, selector in the 3D view." 12:55,
// of o2223: "When I switch to a different surface, I want it to keep the same pattern as the last one. Right now it's jumping, it's showing 02223 and it's
// showing just the plane, so it should … show the fan as the default". 12:28, of ooo: "for the O it keeps the pattern while unfolding, whereas for the
// triple O the pattern is not being used".
// The class: every surface that opens into a tile. Seven had a drawing for the print; on all the others the Surface showed the page's own bare figure, with no
// list of prints. That figure wears the print now (src/skin-sheet.js), and it keeps it as it opens in Unfold.
const SWEEP = ['o*333', 'o2223', 'o2', 'o23', 'oooo', 'oo2', 'o*', 'of', 'oii', 'o**', 'xxx', '2*22', '*237', '23i', '*2222', '3*3', '**2', '22*', '4*2', '22x', 'xx', '*x', '*632', '333', '3*2', '532', '*532', '*', 'x', '2x', 'oo', 'ooo', 'o', '**', '2222', '3333'];
/** What has no pattern that a print could show wears nothing: a ball whose two cone points are not alike, and one with no symmetry at all. (22f and 2∗∞ were the two here until Thu 24 Dec 2026: they wear the print now) */
const BARE = ['23', '1'];

/** What stands in the Surface: the print, whether the figure wears it, the list and the address. */
const up = (page) => page.evaluate(() => {
  const s = window.orbiflow.state(), k = document.getElementById('print-pick'), q = k.getBoundingClientRect(), sv = document.getElementById('sv-key');
  const at = q.width > 20 ? document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2) : null;
  return { sig: s.sig, print: s.print, main: s.main, torus: document.querySelector('[data-torus]')?.dataset.torus || '', list: !!at && (at === k || k.contains(at)), address: s.address, drawings: !sv.hidden && sv.getClientRects().length > 0 };
});
/** The figure's own pixels, as the stage draws it now: a list of colours, all of them where the figure is. */
const figure = (page) => page.evaluate(() => {
  window.orbiflow.stage.dropLast?.(); window.orbiflow.stage.render(performance.now());
  const t = document.createElement('canvas'), n = 160; t.width = t.height = n;
  const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(document.getElementById('c3'), 0, 0, n, n);
  const d = g.getImageData(0, 0, n, n).data, px = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) px.push([d[i], d[i + 1], d[i + 2]]);
  return px;
});
/** What is open, as it stands on the screen (the stage's canvas keeps nothing between two pictures, and at the end the Pattern's own lies there): what is not the ground, which is the colour of the box's corner. */
async function sheet(page) {
  const png = await boxOf(page, { scale: 'css' });
  return page.evaluate(async (src) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + src; await im.decode();
    const t = document.createElement('canvas'), n = 200; t.width = t.height = n;
    const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data, px = [];
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 40) px.push([d[i], d[i + 1], d[i + 2]]);
    return px;
  }, png);
}
const apart = (a, b) => { const n = Math.min(a.length, b.length); let far = 0; for (let i = 0; i < n; i++) if (Math.abs(a[i][0] - b[i][0]) + Math.abs(a[i][1] - b[i][1]) + Math.abs(a[i][2] - b[i][2]) > 40) far++; return n ? far / n : 0; };
const hueOf = ([r, g, b]) => { const M = Math.max(r, g, b), m = Math.min(r, g, b), c = M - m; return c < 14 ? -1 : 60 * (M === r ? ((g - b) / c + 6) % 6 : M === g ? (b - r) / c + 2 : (r - g) / c + 4); };
/** The share of blue among them: the Quotient's first pair of tones, on every surface with one pair of pants or none (src/quotient-palette.js). The bare figure is green and sand. */
const blue = (px) => px.filter((p) => { const h = hueOf(p); return h > 196 && h < 216; }).length / Math.max(1, px.length);
const pct = (v) => (100 * v).toFixed(0) + ' %';

section('his notes of Tue 22 Dec 2026, 12:23, 12:28 and 12:55: every surface that opens into a tile wears the print in the Surface, with the list of prints; the print stays from one to the next, and while the figure unfolds', async () => {
  const err0 = errors.length;
  const type = async (page, sig) => { await page.fill('#custom-in', sig); await page.press('#custom-in', 'Enter'); await rest(page); await waitFrames(page, 4); };

  // -- 12:23 and 12:55: the list on every surface, and the print that was up
  for (const [id, scheme] of [['laptop', 'dark'], ['pixel-10', 'light']]) {
    const { ctx, page } = await openBare(contextOf(pick(id)[0], { colorScheme: scheme }), 'k=o*333&tab=surface');
    await rest(page); await waitFrames(page, 4);
    const first = await up(page);
    ok(first.print === 'quotient' && first.torus === 'paint' && first.list && (await checkedPrint(page)) === 'quotient' && !first.drawings && !/&sv=/.test(first.address),
      `${id}: o*333 opens in the Surface wearing the Quotient, with the list of prints at hand; it is the page's own figure, so there is no key for other drawings and the address names none`, `(${first.address})`);
    const wrong = [];
    for (const sig of SWEEP) {
      await type(page, sig);
      const s = await up(page), px = await figure(page);
      if (s.main !== 'surface' || s.print !== 'quotient' || s.torus !== 'paint' || !s.list || px.length < 1500 || !(sig === 'ooo' || sig === 'oooo' ? blue(px) > 0.1 : blue(px) > 0.3)) wrong.push(`${sig}: ${s.print}, ${s.torus || 'bare'}, the list ${s.list ? 'at hand' : 'missing'}, ${pct(blue(px))} blue of ${px.length}`);
    }
    ok(!wrong.length, `${id}: the ${SWEEP.length} surfaces of the sweep, one after another, wear the Quotient, and each has the list`, wrong.join(' | '));
    const bare = [];
    for (const sig of BARE) { await type(page, sig); const s = await up(page), px = await figure(page); if (s.torus || blue(px) > 0.1) bare.push(`${sig}: ${s.torus}, ${pct(blue(px))} blue`); }
    ok(!bare.length, `${id}: a ball whose two cone points are not alike, and one with no symmetry, have no pattern for a print and keep the page's own colours`, bare.join(' | '));
    if (id !== 'laptop') { await ctx.close(); continue; }

    // (a print of his choice, moving or not, is the next surface's too, and is seen on it)
    for (const print of ['clocks', 'scrolls', 'weave']) {
      await type(page, 'o2223');
      const plain = await figure(page);
      await pickPrint(page, print); await page.waitForFunction((p) => ['weave', 'kagome'].includes(p) ? ['weave', 'kagome'].includes(window.orbiflow.state().print) : window.orbiflow.state().print === p, print); await rest(page); await waitFrames(page, 6);
      const kept = [], alike = (p) => p === print || (print === 'weave' && p === 'kagome');
      if (!(apart(plain, await figure(page)) > 0.3)) kept.push('o2223: the figure did not change');
      for (const sig of ['*632', '532', 'oo', 'o*333', '3333', '*237']) {
        await type(page, sig);
        const s = await up(page);
        if (!alike(s.print) || s.torus !== 'paint' || !s.list) kept.push(`${sig}: ${s.print}, ${s.torus || 'bare'}`);
      }
      ok(!kept.length, `${print}, chosen on o2223, is put on the surfaces typed after it: *632, 532, oo, o*333, 3333, *237`, kept.join(' | '));
      await pickPrint(page, 'quotient'); await page.waitForFunction(() => window.orbiflow.state().print === 'quotient'); await rest(page);
    }

    // (a cone point and a corner in sight have the sign of their order beside them on the painted figure too, as on the bare one, print by print)
    const signs = () => page.evaluate(() => [...document.querySelectorAll('#labels3 .fig-label')].filter((e) => e.style.visibility !== 'hidden' && e.querySelector('svg') && e.getClientRects().length).length), few = [];
    for (const sig of ['o2223', '*532', '532', '2*22', '*23i']) { await type(page, sig); const on = await signs(); await page.evaluate(() => window.orbiflow.setPrint('plane')); await rest(page); await waitFrames(page, 4); const off = await signs(); await page.evaluate(() => window.orbiflow.setPrint('quotient')); await rest(page); if (!(off > 0 && on === off)) few.push(`${sig}: ${on} painted, ${off} bare`); }
    ok(!few.length, 'the signs of the orders stand by the cone points and the corners of the painted figure, as many as of the bare one', few.join(' | '));
    // (the scissors cut the figure that is there, his asks of Wed 23 Dec 2026: it wears a print under them, with its names beside it, and wears one when they are put away: the Pebbles of the cut, which stay
    // for a look, his note of Mon 14 Dec, 10:03. Until Thu 24 Dec it gave way to the page's bare one)
    await type(page, 'o2223');
    await page.evaluate(() => window.orbiflow.setPrint('plane')); await rest(page); await waitFrames(page, 4); const bared = await figure(page);
    await page.evaluate(() => window.orbiflow.setPrint('quotient')); await rest(page);
    await page.evaluate(() => window.orbiflow.setDecompose(true)); await rest(page); await waitFrames(page, 6);
    // (a twentieth to a fifth of a second after it stands the page moves once more for as long, and while it moves the names are in its picture and not beside it: so they are asked for until it stands for good)
    const beside = () => [...document.querySelectorAll('#labels3 > .fig-label')].filter((e) => getComputedStyle(e).visibility !== 'hidden' && (e.textContent || e.querySelector('svg')) && e.getClientRects().length).length;
    await page.waitForFunction(`(${beside})() >= 4`, null, { timeout: 3000 }).catch(() => {});
    const cut = await up(page), under = await figure(page), named = await page.evaluate(beside);
    await page.evaluate(() => window.orbiflow.setDecompose(false)); await rest(page); await waitFrames(page, 6);
    const whole = await up(page), dressed = await figure(page);
    ok(under.length > 1500 && named >= 4 && apart(bared, under) > 0.3 && whole.torus === 'paint' && dressed.length > 1500 && apart(bared, dressed) > 0.3, 'under the scissors the figure stays, cut, in a print and with its names beside it; with them put away it wears a print', `(${cut.print}, ${named} names, ${pct(apart(bared, under))} another colour than the bare figure; then ${whole.print}, ${pct(apart(bared, dressed))})`);
    await page.evaluate(() => window.orbiflow.setPrint('quotient')); await rest(page);

    // (Plain is the page's own figure as it always was; and the print is on it again when it is chosen)
    await type(page, 'o2223');
    const worn = await figure(page);
    await page.evaluate(() => window.orbiflow.setPrint('plane')); await rest(page); await waitFrames(page, 4);
    const off = await figure(page), offAt = await up(page);
    await pickPrint(page, 'quotient'); await rest(page); await waitFrames(page, 4);
    const on = await figure(page);
    ok(blue(worn) > 0.3 && blue(off) < 0.05 && offAt.torus === 'plane' && /&coat=plane/.test(offAt.address) && Math.abs(off.length - worn.length) < 0.02 * worn.length && apart(worn, on) < 0.02,
      'Plain takes the print off: the same figure in the same place in the page\'s own colours, and the address says so; the Quotient puts it on again', `(blue ${pct(blue(worn))}, ${pct(blue(off))}, ${pct(blue(on))}; ${worn.length} and ${off.length} px)`);
    await ctx.close();
  }

  // -- 12:28: the print stays on the figure while it opens, and on every copy of the tile. (At the end the Pattern itself lies there, with a pair of tones for each pair of pants: o2223 has three, and less blue)
  {
    const { ctx, page } = await openBare(contextOf(pick('laptop')[0]), 'k=o2223&tab=surface');
    await rest(page);
    const lost = [], tones = [];
    for (const sig of ['o2223', 'o*333', 'o2', '*237', '532', '4*2', 'xx', 'oii']) {
      await type(page, sig);
      if (!(await page.evaluate(() => { const u = window.orbiflow.state().unfold; return !!u; }))) { lost.push(sig + ': no unfolding'); continue; }
      await page.click('#unf-open'); await page.waitForFunction(() => window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 20000 }).catch(() => null);
      for (const pos of [0.02, 0.35, 0.7, 1]) {
        await page.evaluate((p) => window.orbiflow.unfold.to(p), pos); await waitFrames(page, 4);
        const px = await sheet(page);
        if (!(blue(px) > (sig === 'o2223' && pos === 1 ? 0.15 : 0.25) && px.length > 1500)) lost.push(`${sig} at ${pos}: ${pct(blue(px))} blue of ${px.length}`);
        if (pos === 1 && sig === '*237') { const l = px.filter((p) => { const h = hueOf(p); return h > 196 && h < 216; }).map((p) => p[2]).sort((a, b) => a - b); tones.push(l[Math.floor(0.2 * l.length)], l[Math.floor(0.8 * l.length)]); }
      }
      await page.evaluate(() => window.orbiflow.unfold.close()); await page.waitForFunction(() => !window.orbiflow.unfold.state().open, null, { timeout: 20000 }).catch(() => null); await rest(page);
    }
    ok(!lost.length, 'the Quotient stays on the sheet from the figure to the pattern: a handle with cone points or a mirror, a cap, a ball, a ring, a bottle, a cusp', lost.join(' | '));
    ok(tones[1] - tones[0] > 25, 'and the tiles of *237 are light and deep in turn, as the Pattern has them: a mirror image is the sheet\'s other side', `(blue ${tones.join(' and ')} of 255)`);
    await ctx.close();
  }
  // -- what happens to the sheet while it is open: another print, Plain, a lost WebGL context; and what a print that moves asks of the card
  {
    const { ctx, page } = await openBare(contextOf(pick('laptop')[0]), 'k=o2223&tab=surface');
    await rest(page);
    await page.click('#unf-open'); await page.waitForFunction(() => window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 20000 });
    await page.evaluate(() => window.orbiflow.unfold.to(0.7)); await waitFrames(page, 4);
    const put = async (print) => { await page.evaluate((p) => window.orbiflow.setPrint(p), print); await rest(page); await waitFrames(page, 6); return sheet(page); };
    const quotient = blue(await sheet(page)), plain = await put('plane'), again = blue(await put('quotient'));
    ok(quotient > 0.4 && blue(plain) < 0.05 && again > 0.4, 'with the sheet open, Plain takes the print off it and the Quotient puts it on again, at once', `(blue ${pct(quotient)}, ${pct(blue(plain))}, ${pct(again)})`);
    await page.evaluate(async () => {
      const x = document.getElementById('c3').getContext('webgl2').getExtension('WEBGL_lose_context'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
      x.loseContext(); await wait(300); x.restoreContext(); await wait(600);
    });
    // (its programs are made again, which a busy machine takes its time for)
    let back = 0; const t0 = Date.now(), gone = blue(await sheet(page));
    while (Date.now() - t0 < 8000) { await waitFrames(page, 6); back = blue(await sheet(page)); if (Math.abs(back - quotient) < 0.05) break; await page.waitForTimeout(150); }
    ok(Math.abs(back - quotient) < 0.05, 'a WebGL context that is lost and comes back brings the print back on the sheet', `(blue ${pct(quotient)} before, ${pct(gone)} as it comes back, ${pct(back)} after ${Date.now() - t0} ms more)`);
    // (a question to the card waits for all it has in hand: 14 ms of every frame with the Jets on *632, until the bake asked none. The renderer's own timer asks two a picture, of what is ready.
    // And since Thu 24 Dec 2026, when the figure itself began to open on the stage, the page's meter of pops looks at it there some seven times a second (canvas-probe.js, createCardLook). It asks what is
    // bound, one thing right after the other, to bind it again, and that the browser answers by itself: its question about the framebuffer, which comes right behind the one about the other framebuffer, is
    // not counted)
    await put('jets'); await page.waitForTimeout(800);
    const asked = await page.evaluate(async () => {
      const gl = document.getElementById('c3').getContext('webgl2'), P = WebGL2RenderingContext.prototype, was = P.getParameter, draws = () => window.orbiflow.stage.blurInfo().draws, before = draws();
      let n = 0, last = 0;
      P.getParameter = function (k) { if (this === gl) { if ([gl.VIEWPORT, gl.COLOR_CLEAR_VALUE].includes(k) || (k === gl.FRAMEBUFFER_BINDING && last !== gl.READ_FRAMEBUFFER_BINDING)) n++; last = k; } return was.call(this, k); };
      await new Promise((r) => setTimeout(r, 1200));
      P.getParameter = was;
      return { n, drawn: draws() - before };
    });
    ok(asked.drawn > 3 && asked.n === 0, 'the Jets move on the open sheet, and the graphics card is not asked what it was set to', `(${asked.drawn} pictures, ${asked.n} questions)`);
    await ctx.close();
  }
  // -- his notes of Sat 5 Dec 2026, 23:40, and Fri 11 Dec, 20:43, hold for the painted figure too: an end at infinity fades out, no hair and no tongue cut off square
  for (const [sig, many] of [['*23i', 1], ['*iii', 3], ['23i', 1], ['oii', 2], ['o*i', 1], ['*i*', 1]]) {
    const { ctx, page } = await openBare({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 2 }, `k=${sig}&tab=surface`);
    await rest(page); await waitFrames(page, 4);
    const ends = await page.evaluate((ways) => {
      const S = window.orbiflow.stage, c = S.canvas, o = document.createElement('canvas'), g = o.getContext('2d', { willReadFrequently: true });
      o.width = c.width; o.height = c.height; S.expose({ ...S.view });
      g.fillStyle = getComputedStyle(document.body).backgroundColor; g.fillRect(0, 0, o.width, o.height); g.drawImage(c, 0, 0);
      const k = c.width / c.getBoundingClientRect().width, ground = g.getImageData(2, 2, 1, 1).data;
      // (the strongest ink about the axis there, the two mirrors of a corner among it, as a distance in colour from the ground)
      const ink = (w) => { const q = S.project(w), n = 10, d = g.getImageData(Math.round(q.x * k) - n, Math.round(q.y * k) - n, 2 * n + 1, 2 * n + 1).data; let far = 0; for (let i = 0; i < d.length; i += 4) far = Math.max(far, Math.abs(d[i] - ground[0]) + Math.abs(d[i + 1] - ground[1]) + Math.abs(d[i + 2] - ground[2])); return far; };
      return ways.map((way) => way.map(ink));
    }, endPlaces(sig, [0.2, 0.75, 1.08]));
    ok(ends.length === many && ends.every(([mid, late, past]) => mid > 80 && late < 0.75 * mid && past < 24), `${sig}: ${many === 1 ? 'its end' : `each of its ${many} ends`} at infinity fades out on the painted figure`, `(ink a fifth of the way out, three quarters and past the end: ${ends.map((e) => e.join(', ')).join('; ')})`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no console errors', errors.slice(err0, err0 + 3).join(' | '));
}, 24);

// Until Wed 23 Dec 2026 the sheets of `of` and o2223 were laid out in the disc whose radii are true, and the fluid was drawn in Poincaré's: 61 of 242 places on a seam of `of` had other ink than the other side. Since Tue 29 Dec 2026 a figure on
// a card of the first class reads a flow off several copies of the surface, about another place than its own sheet's middle (src/coat-place.js); on other cards it is read as it was. So both are asked, and every edge between two copies
// with the seams, once the streams have come to them: 8 s of the page's own clock. And a round and a flat one, whose picture is laid over their sheet since Wed 30 Dec 2026: for some hours of that day the ball's window of finer ink ended too near to what is
// read, so that one side of a seam had the ball's own ink, and 432 a step of the light across it, by 5.6 of 255 on the mean of its seams.
section('the Jets on the figure go on over the seams of its sheet, and from one copy of the surface to the next', async () => {
  const err0 = errors.length;
  for (const [id, card, sigs] of [['laptop', 'Apple M5 Max', ['of', 'o2223', 'oo', '22f', '23i']], ['pixel-10', 'PowerVR D-Series DXT-48-1536', ['of', 'o2223', 'oo']]]) {
    const said = [], torn = [];
    for (const sig of sigs) {
      const { ctx, page } = await steppedAt(pick(id)[0], `k=${sig}&print=jets&tab=surface&dec=0`, '', true, card);
      await page.evaluate(() => window.__step.frames(480));
      const { n, lit, apart: other, how } = await seamsOf(page);
      said.push(`${sig}: of ${n} pairs of places ${lit} have ink and ${other} differ, ${how}`); if (!(n > 60 && lit > 10 && other <= 0.04 * n)) torn.push(sig);
      await ctx.close();
    }
    ok(!torn.length, `${id}: at all the places of the picture where one point of the figure is read there is one ink, on ${sigs.join(', ')}`, `(${torn.length ? `not on ${torn.join(', ')}; ` : ''}${said.join('; ')})`);
  }
  const said = [], torn = [];
  for (const sig of ['432', '532', '632']) {
    const { ctx, page } = await steppedAt(pick('laptop')[0], `k=${sig}&print=jets&tab=surface&dec=0`, '', true, 'Apple M5 Max');
    await page.evaluate(() => window.__step.frames(200));
    const { n, lit, off, how } = await seamsOf(page);
    said.push(`${sig}: ${off.toFixed(2)} over ${n} pairs of places, ${lit} with ink, ${how}`); if (!(n > 60 && lit > 10 && off < 3.5)) torn.push(sig);
    await ctx.close();
  }
  ok(!torn.length, 'laptop: and the light goes on over the seams of a round and a flat one, on 432, 532 and 632: the two sides differ by less than 3.5 of 255', `(${torn.length ? `not on ${torn.join(', ')}; ` : ''}${said.join('; ')})`);
  // (and the stage that all that is painted on lies out of sight over the top of the page. From there down it made the page longer than its window: by 153 px in every print that stands, since the night of 23 Dec, and for some hours of Wed 30 Dec by 250 in the
  // Jets on ∞×, whose picture is three times as high as wide)
  const longer = [];
  for (const [sig, print] of [['ix', 'jets'], ['226', 'jets'], ['ix', 'chain'], ['oo', 'weave']]) {
    const { ctx, page } = await steppedAt(pick('laptop')[0], `k=${sig}&print=${print}&tab=surface&dec=0`, '', true, 'Apple M5 Max');
    await page.evaluate(() => window.__step.frames(20));
    const [by, high] = await page.evaluate(() => [document.scrollingElement.scrollHeight - innerHeight, Math.round(document.getElementById('slot-small').getBoundingClientRect().height)]); longer.push([sig, print, by, high]);
    await ctx.close();
  }
  ok(longer.every(([, , by]) => by <= 0) && longer.some(([, , , high]) => high > 900), 'laptop: with the Surface in front the page is as long as its window, however high the stage is that the shape\'s print is painted on', `(${longer.map(([sig, print, by, high]) => `${sig} in the ${print}: ${by} px longer, a stage ${high} px high`).join('; ')})`);
  ok(errors.length === err0, 'no console errors on the way', errors.slice(err0, err0 + 3).join(' | '));
}, 14);
