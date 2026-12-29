import { section, errors, ok } from '../harness.mjs';
import { pct } from '../helpers/pct.mjs';
import { stepped } from '../helpers/stepped.mjs';

// (The marks of the disc and of Klein's chart are in the folding painter's atlas at zoom 1, and lie over its picture from where a line of the atlas would come out too wide. The measure is that of the sections on his note of Fri 11 Dec 2026,
// 22:04, which have the marks hidden: so nobody saw that every cut line of the page went from a hair to a full line in one picture, 13 % of white in a cell on o2 in Klein's chart and 35 on ∗23∞. Six in a hundred are asked for, not the five of those sections: the marks of the cusps are the
// pane's own since Mon 28 Dec 2026, and where a zoom sets out each goes over from the dot as it stands to its smear over a px and a half, 5.6 in the cell that its edge lies in. Eight since that afternoon, when the marks became twice as large: the edge of a dot 14 px across runs through the whole of a cell, where that of one of 7 left half of it)
section('with the marks shown, zoomed by hundredths past where they leave the folded picture\'s atlas, and past where the other painter takes over, and back, in the disc and in Klein\'s chart: no line and no mark changes in one picture (Hub #570)', async () => {
  const err0 = errors.length, rows = [], said = [], { ctx, page } = await stepped('k=3333&print=chain&marks=1', 'ipad-chrome');
  for (const [sig, chart, a, b] of [['o2', 'disc', 1.1, 1.75], ['23x', 'disc', 1.1, 1.75], ['*642', 'disc', 1.1, 1.75], ['3333', 'disc', 1.1, 2], ['23i', 'disc', 0.96, 1.4], ['*23i', 'disc', 0.96, 1.4], ['o2', 'klein', 0.55, 0.9], ['*23i', 'klein', 0.55, 0.9]]) {
    const z = await page.evaluate(async ({ hash, a, b }) => { const S = window.__step; location.hash = hash; await S.breathe(); await S.frames(90); await S.breathe(); return { in: await window.__drive.zoom(a, b, 24, 5), out: await window.__drive.zoom(b, a, 24, 5), shown: [window.orbiflow.state().sig, window.orbiflow.state().chart, window.orbiflow.state().marksOn ? '' : 'with the marks hidden'].join(' ').trim() }; }, { hash: `k=${sig}&chart=${chart}&print=chain&marks=1&dec=0`, a, b });
    said.push(`${z.shown} ${pct(z.in.max)}/${pct(z.out.max)}`); if (/hidden/.test(z.shown)) rows.push(z.shown);
    for (const way of ['in', 'out']) { const w = z[way]; if (!(w.max <= 0.08 && w.frames > 30)) rows.push(`${z.shown}, zooming ${way}: ${pct(w.max)} of white in the cell at (${w.x}, ${w.y}) as the zoom came to ${w.at} (${w.was} → ${w.is}), and ${w.over} cells in all above 5% in ${w.frames} frames`); }
  }
  await ctx.close();
  ok(rows.length === 0 && said.length === 8, 'no cell of 8 px changes its light by more than 8% beyond the zoom itself', rows.length ? rows.join('; ') : `(the worst cell, in/out: ${said.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 45);

// (The mirrors that run up a cusp come out the wider in the atlas the deeper in it the picture stands. While that was told by the picture's own depth, a plain drag at zoom 1 brought ∗23∞'s cusp in and in one picture the whole of it changed:
// eight in a hundred more light, a hundred white dots by the rim, and black lobes with broken arcs on both sides of each cusp)
section('at zoom 1 a slow drag that brings a cusp with mirrors in changes the picture from place to place and at no moment (Hub #570)', async () => {
  const err0 = errors.length, rows = [], said = [], { ctx, page } = await stepped('k=*23i&print=chain&marks=1&dec=0', 'ipad-chrome');
  for (const print of ['chain', 'rings']) {
    const row = await page.evaluate(async (hash) => {
      const S = window.__step, K = window.__ink; location.hash = hash; await S.breathe(); await S.frames(90); await S.breathe();
      const c = document.getElementById('c2'), box = c.getBoundingClientRect(), disc = window.orbiflow.disc, cx = disc.cx(), cy = disc.cy(), R = disc.Rpx(), n = 26, out = []; let y = box.top + cy - 1.5 * n; const x = box.left + cx;
      const hand = (type, down) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, buttons: down, pressure: down ? 0.5 : 0 }));
      // (the light of the disc, and how many of its places by the rim are near white, which none of the print's inks is, nor since Mon 28 Dec 2026 the points' own marks, .56 of white: 0.65 and more. The marks of the cusps are white and stand on the rim itself, 27 px into the picture, 13 until Mon 28 Dec 2026: what is asked is asked further in)
      const look = () => { const { w, h, o } = K.grab(); let light = 0, white = 0, m = 0; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const r = Math.hypot(i + 0.5 - cx, j + 0.5 - cy) / R; if (r > 0.995) continue; const k = 3 * (j * w + i); light += 0.2126 * o[k] + 0.7152 * o[k + 1] + 0.0722 * o[k + 2]; m++; if (r > 0.8 && r < 1 - 30 / R && Math.min(o[k], o[k + 1], o[k + 2]) > 0.65) white++; } return [light / m, white]; };
      await S.frame(() => hand('pointerdown', 1)); for (let i = 0; i < n; i++) { y += 3; for (let k = 0; k < 3; k++) await S.frame(() => hand('pointermove', 1)); out.push(look()); } await S.frame(() => hand('pointerup', 0)); await S.frames(60);
      return out;
    }, `k=*23i&chart=disc&print=${print}&marks=1&dec=0`);
    const most = Math.max(...row.slice(1).map(([l], i) => Math.abs(l / row[i][0] - 1))), white = Math.max(...row.slice(1).map(([, w], i) => Math.abs(w - row[i][1])));
    said.push(`${print} ${pct(most)} and ${white}`); if (!(most <= 0.025 && white <= 15 && row[0][0] > 0.005)) rows.push(`${print}: ${pct(most)} of the disc's light from one step to the next, and ${white} near-white places more or fewer by the rim`);
  }
  await ctx.close();
  ok(rows.length === 0 && said.length === 2, 'from one step of 3 px to the next no more than 2.5% of the disc\'s light comes or goes, and no more than 15 near-white places by its rim', rows.length ? rows.join('; ') : `(${said.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 6);
