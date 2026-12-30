import { section, errors, ok } from '../harness.mjs';
import { pick } from '../../lib/devices.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

// ---- His answer of Tue 29 Dec 2026, 00:39: "Yes, the strand should have one color". On the closed shape of a ball or a flat surface the bands of the Weave that the surface's own turns and mirrors lay on one another are one strand, and it had
// two or three colours, with a straight edge between them (src/weave-strands.js). The Pattern keeps its own: the sheet goes over to them in the middle of the fold (src/torus-print.js, RECOLOURS), and with the scissors on the small pane has them.
// What is asked, by the pixels: one colour on the shapes that have one strand alone, and more once they are open; that no picture has the ink in another colour at a stroke, under a thumb, under a hand that turns the figure meanwhile, there
// and back; and that the sheet is seen once in each, for the colours go over on the sheet itself. (Which strand is which, over every surface and Length, is reckoned in test/weave-strands.test.js. A builder's own trials did not see the last
// two: under a thumb the picture of before stood 30 to 90 px beside the sheet for a fifth of a second)

/** What the page is asked: the share that each colour of the Weave has of the ink on the stage's canvas now, how much of the picture the figure fills, and of the places that have ink now and had it in the picture asked before, how many have another colour. */
const prepare = (page) => page.evaluate(() => {
  const S = window.orbiflow.stage, INKS = { blue: 201, orange: 26, purple: 316, green: 164 }, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); let was = null;
  window.__inks = (from = S.canvas, [x, y, w, h] = [0, 0, from.width, from.height]) => {
    const k = Math.min(1, 700 / w); c.width = Math.round(w * k); c.height = Math.round(h * k); g.clearRect(0, 0, c.width, c.height); g.drawImage(from, x, y, w, h, 0, 0, c.width, c.height);
    const { width: W, height: H } = c, { data: d } = g.getImageData(0, 0, W, H), names = Object.keys(INKS), has = new Int8Array(W * H).fill(-1), sum = Object.fromEntries(names.map((k) => [k, 0])), now = new Int8Array(W * H).fill(-1); let ink = 0, fills = 0, both = 0, other = 0;
    for (let i = 0, k = 0; k < has.length; i += 4, k++) {
      const [r, gr, b] = [d[i], d[i + 1], d[i + 2]], M = Math.max(r, gr, b), m = Math.min(r, gr, b); if (d[i + 3] > 128) fills++;
      if (M - m < 60) continue;
      const hue = 60 * (M === r ? ((gr - b) / (M - m) + 6) % 6 : M === gr ? (b - r) / (M - m) + 2 : (r - gr) / (M - m) + 4), off = (a) => Math.min(Math.abs(hue - a), 360 - Math.abs(hue - a)), of = names.reduce((a, b) => (off(INKS[a]) < off(INKS[b]) ? a : b));
      has[k] = off(INKS[of]) < 18 ? names.indexOf(of) : names.length;
    }
    // (the ink inside the bands alone: the sheet's sides are lines of a pixel or two, in the colours of the group's own marks)
    for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) { const k = y * W + x, v = has[k]; if (v < 0 || [k - 3, k + 3, k - 3 * W, k + 3 * W].some((n) => has[n] !== v)) continue; ink++; now[k] = v; if (v < names.length) sum[names[v]]++; }
    if (was?.length === now.length) for (let k = 0; k < now.length; k++) if (now[k] >= 0 && was[k] >= 0) { both++; other += +(now[k] !== was[k]); }
    was = now;
    return { ...Object.fromEntries(Object.entries(sum).map(([a, n]) => [a, n / Math.max(1, ink)])), ink, fills: fills / (W * H), other: both > 300 ? other / both : 0 };
  };
});
const go = (page, n) => page.evaluate((n) => window.__step.frames(n).then(() => 0), n), look = (page) => page.evaluate(() => { const S = window.orbiflow.stage; S.render(performance.now()); return window.__inks(); });
const settle = async (page) => { for (let k = 0; k < 40; k++) { await go(page, 10); if (await page.evaluate(() => { const o = window.orbiflow; return !!o?.stage && !o.state().figureWaits && !o.state().moving; })) break; } await go(page, 60); };
/** The thumb from the shape past the middle of the fold and back again, in three quarters of a second each way. turns: under a hand that turns the figure meanwhile. */
const thumb = (page, turns) => page.evaluate(async (turns) => {
  const S = window.__step, U = window.orbiflow.unfold, stage = window.orbiflow.stage, el = stage.canvas, box = el.getBoundingClientRect(), out = []; let x = box.left + 0.4 * box.width; const y = box.top + 0.5 * box.height;
  const pointer = (type, buttons) => { const ev = new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 9, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons }); Object.defineProperty(ev, 'timeStamp', { value: performance.now() }); el.dispatchEvent(ev); };
  const at = async (j) => { await S.frame(() => { if (turns) { x += 6; pointer('pointermove', 1); } U.to(j); }); stage.render(performance.now()); out.push({ j, ...window.__inks() }); };
  if (turns) pointer('pointerdown', 1);
  for (let i = 0; i <= 45; i++) await at(0.05 + (0.33 * i) / 45);
  for (let i = 0; i < 20; i++) await at(0.38);
  for (let i = 0; i <= 45; i++) await at(0.38 - (0.33 * i) / 45);
  for (let i = 0; i < 20; i++) await at(0.05);
  if (turns) pointer('pointerup', 0);
  return out;
}, turns);
/**
 * A quick thumb, from the shape to among the copies in so many pictures, twice: as it is, and with the colours of both pictures there at a stroke. Where the tile lies flat, copies beside it, the two are to be the same: by how much of the ink they
 * are not. Then a press on the rail at another place, and how much of the ink has another colour in the first picture after it than in the one at rest there. (Two readers' finds of the same day: the picture of before was mixed in at places that are
 * not its own, and for a tenth of a second the last picture of the shape lay torn over the copies. The first picture is softer than the one at rest, and so has less clear ink: 82 % of it on 332. An empty one would have none)
 */
const quickly = (page, n) => page.evaluate(async (n) => {
  const S = window.__step, U = window.orbiflow.unfold, stage = window.orbiflow.stage, was = stage.recolour, runs = [], c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  const picture = () => { stage.render(performance.now()); c.width = 480; c.height = Math.round((480 * stage.canvas.height) / stage.canvas.width); g.drawImage(stage.canvas, 0, 0, c.width, c.height); return g.getImageData(0, 0, c.width, c.height).data; };
  for (const atOnce of [false, true]) {
    stage.recolour = atOnce ? () => was(0) : was; await S.frame(() => U.to(0.1)); await S.frames(30); const out = [];
    for (let i = 1; i <= n + 6; i++) { await S.frame(i <= n ? () => U.to(0.1 + (0.65 * i) / n) : null); const d = picture(); if (U.state().tile > 0) out.push(d); }
    runs.push(out);
  }
  stage.recolour = was;
  const stray = runs[0].map((a, k) => { const b = runs[1][k]; let ink = 0, off = 0; for (let i = 0; i < a.length; i += 4) { ink += +(Math.max(b[i], b[i + 1], b[i + 2]) - Math.min(b[i], b[i + 1], b[i + 2]) > 60); off += +([0, 1, 2].some((q) => Math.abs(a[i + q] - b[i + q]) > 24)); } return off / Math.max(1, ink); });
  await S.frame(() => U.to(0.05)); await S.frames(30); await S.frame(() => U.to(0.62)); stage.render(performance.now()); const first = window.__inks(); await S.frames(40); stage.render(performance.now()); const rest = window.__inks();
  return { pictures: stray.length, stray: Math.max(...stray), torn: rest.other, share: first.ink / Math.max(1, rest.ink) };
}, n);
const most = (s) => Math.max(s.blue, s.orange, s.purple, s.green), words = (s) => ['blue', 'orange', 'purple', 'green'].filter((k) => s[k] > 0.01).map((k) => `${k} ${(100 * s[k]).toFixed(0)} %`).join(', ');

section('his answer of Tue 29 Dec 2026, 00:39 ("Yes, the strand should have one color"): on the closed shape a strand of the Weave has one color, the Pattern keeps its own, and Unfold goes over from the one to the other by and by', async () => {
  const err0 = errors.length, shapes = [], strokes = [], twice = [], said = [], quick = []; let widest = 0;
  for (const [sig, theme, one] of [['532', 'dark', true], ['332', 'light', true], ['442', 'dark', false]]) {
    const { ctx, page } = await steppedAt(pick('laptop')[0], `k=${encodeURIComponent(sig)}&print=weave&tab=surface&marks=0&unf=0.05&theme=${theme}`, 'tier=0');
    try {
      await settle(page); await prepare(page);
      const shut = await look(page), plainly = await (async () => { const { ctx, page } = await steppedAt(pick('laptop')[0], `k=${encodeURIComponent(sig)}&print=pebbles&tab=surface&marks=0&unf=0.05&theme=${theme}`, 'tier=0'); try { await settle(page); await prepare(page); return await thumb(page, false); } finally { await ctx.close(); } })();
      for (const turns of [false, true]) {
        const seen = await thumb(page, turns), open = seen[60], back = seen.at(-1), says = `${sig}, ${theme}${turns ? ', turned by a hand' : ''}`;
        const apart = Math.max(...['blue', 'orange', 'purple', 'green'].map((k) => Math.abs(back[k] - shut[k])));
        if (one ? most(shut) < 0.98 || most(open) > 0.9 || most(back) < 0.98 : !turns && apart > 0.02) shapes.push(`${says}: closed ${words(shut)}; open ${words(open)}; closed again ${words(back)}`);
        said.push(`${says}: ${words(shut)}, open ${words(open)}`);
        // (from one picture to the next; and beside the same surface in another print, which has the same sheet at each place of the way and keeps its colours: seen twice it would fill more of the picture)
        for (let i = 1; i < seen.length; i++) { if (seen[i].other > 0.3) strokes.push(`${says}, at ${seen[i].j.toFixed(3)}: ${(100 * seen[i].other).toFixed(0)} % in one picture`); }
        if (!turns) seen.forEach(({ j, fills }, i) => { const more = fills / plainly[i].fills - 1; widest = Math.max(widest, more); if (more > 0.02) twice.push(`${says}, at ${j.toFixed(3)}: ${(100 * more).toFixed(0)} % more of the picture`); });
      }
      quick.push({ sig, ...(await quickly(page, 12)) });
    } finally { await ctx.close(); }
  }
  ok(shapes.length === 0, 'closed, 532 and 332 have one color; open they have more; and closed again one, as 442 has its own again', shapes.length ? shapes.join('; ') : `(${said.join('; ')})`);
  ok(strokes.length === 0, 'and in no picture on the way has much of the ink another color than in the one before', strokes.slice(0, 6).join('; '));
  ok(twice.length === 0, 'nor is the sheet seen twice', twice.length ? twice.slice(0, 6).join('; ') : `(it fills ${(100 * widest).toFixed(1)} % more of a picture than in the Pebbles, at the most)`);

  ok(quick.every((q) => q.pictures > 3 && q.stray < 0.01), 'a quick thumb is among the copies while the colors still go over, and those have no ink of the picture before', `(at the most ${quick.map((q) => `${(100 * q.stray).toFixed(1)} % of the ink on ${q.sig}`).join(', ')})`);
  ok(quick.every((q) => q.torn < 0.05 && q.share > 0.6), 'and at a press on the rail, from the shape in among the copies, the first picture is the one that stands there', `(${quick.map((q) => `${q.sig}: ${(100 * q.torn).toFixed(1)} % of the ink in another color, and ${(100 * q.share).toFixed(0)} % as much of it`).join(', ')})`);

  // With the scissors on, as ×× opens by itself: the Pattern stands beside the shape in a small pane, and has all of its colours; on the shape its green ways and its purple ones are one strand.
  const { ctx, page } = await steppedAt(pick('laptop')[0], 'k=xx&print=weave&tab=surface&marks=0&theme=dark', 'tier=0');
  try {
    await settle(page); await prepare(page);
    const shot = async (sel) => { const box = await page.evaluate((sel) => { const { left, top, width, height } = document.querySelector(sel).getBoundingClientRect(); return { x: left, y: top, width, height }; }, sel), png = (await page.screenshot({ clip: box })).toString('base64'); return page.evaluate(async (png) => { const im = new Image(); im.src = `data:image/png;base64,${png}`; await im.decode(); return window.__inks(im, [0, 0, im.width, im.height]); }, png); };
    const pane = await shot('#stage2'), shape = await shot('#stage3'), beside = await page.evaluate(() => { const [a, b] = ['#stage2', '#stage3'].map((s) => document.querySelector(s).getBoundingClientRect()); return a.width > 100 && b.width > 100 && (a.left >= b.right - 2 || b.left >= a.right - 2 || a.top >= b.bottom - 2 || b.top >= a.bottom - 2); });
    ok(beside && pane.green > 0.08 && pane.purple > 0.08, 'with the scissors on, the small Pattern beside ×× keeps its green ways and its purple ones', `(${words(pane)})`);
    ok(shape.green < 0.01 && shape.purple > 0.2, 'which are one strand on the shape, and purple', `(${words(shape)})`);
  } finally { await ctx.close(); }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | ').slice(0, 600));
}, 16);
