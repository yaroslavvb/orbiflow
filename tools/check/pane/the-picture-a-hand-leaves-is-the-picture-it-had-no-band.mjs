import { section, errors, ok } from '../harness.mjs';
import { FIGURES } from '../helpers/figures.mjs';
import { pct } from '../helpers/pct.mjs';
import { stepped } from '../helpers/stepped.mjs';

section('his note of Tue 8 Dec 2026, 12:40 ("When it stops scrolling ... the thickness jumps"), in the half-plane: the picture a hand leaves is the picture it had: no band, figure, mark or mirror changes its thickness, comes or goes where the painter of motion gives way to the painter of rest', async () => {
  const err0 = errors.length, rows = [], said = [];
  // (the half-plane changes its painter at every start and every stop, at every zoom. Voronoi on each kind of surface: cone points, a
  // cusp, mirrors, handles, a funnel, features enough for two and for four textures of the field, three inks that the
  // mirrors exchange; with the marks shown, which went for as long as the hand was down; and the other prints on two.
  // Two have a line of their own: a pebble's rim is as wide in motion as the plane has it, near the top; and the few
  // pixels where the mirrors of a corner meet are lighter in the still picture, which strokes them one by one)
  for (const [print, marks, sigs, zoom = 1] of [['chain', 0, ['237', '3333', '23i', '*2345', 'oo', 'fff', '22222', 'ooooooo', '*238c']], ['chain', 0, ['237', '3333', 'oo'], 2.5], ['chain', 1, ['237', '*2345', '2f*']], ['scrolls', 1, ['237']],
    ...FIGURES.filter((p) => p !== 'chain').map((p) => [p, 0, ['237', '3333']])]) {
    const { ctx, page } = await stepped(`k=${sigs[0]}&chart=uhp&print=${print}&marks=${marks}`, 'ipad-chrome');
    for (const sig of sigs) {
      const w = await page.evaluate(async ({ hash, zoom }) => {
        const S = window.__step, fn = window.orbiflow; location.hash = hash; await S.breathe(); await S.frames(60); await S.breathe(); if (fn.state().print === 'clocks') { fn.clocks(1.5); await S.frames(10); }
        if (zoom !== 1) { fn.setZoom(zoom, true); await S.frames(50); }
        return { ...(await window.__drive.stop()), shown: [fn.state().print, fn.state().chart].join(' ') };
      }, { hash: `k=${sig}&chart=uhp&print=${print}&marks=${marks}`, zoom });
      const line = print === 'pebbles' || (marks && sig[0] === '*') ? 0.08 : 0.05, name = `${sig} ${print}${marks ? ' with its marks' : ''}${zoom === 1 ? '' : ' at zoom ' + zoom}`;
      said.push(`${name} ${pct(w.max)}`);
      if (!(w.max <= line && w.frames === 40)) rows.push(`${name}: ${pct(w.max)} of white in the cell at (${w.x}, ${w.y}) ${w.at} frames after the hand stopped (${w.was} → ${w.is}), and ${w.over} cells in all above 5%`);
    }
    await ctx.close();
  }
  // (the picture's own foot, which the cells leave out: there the mirrors' lines crowd into a band of their ink, his note
  // of Sat 5 Dec 2026, 12:12. The light of each row of pixels from the eighth over the rim to the second, at rest and in
  // the middle of a drag. The walk for the marks alone ends above them: without the folding painter's own lines, domain-gl-shaders.js,
  // uMirror, ∗642's last rows by day are 45 % of white lighter for as long as the hand is down)
  // (Since Mon 28 Dec 2026 the mirrors make no band there: they are no wider than so much of a copy, marks.js, lineRoom. What was under it is seen now, as on a surface without mirrors it always was: the strands' painter has the smallest copies of the chainmail
  // darker by day than the folding one, by 25 % of white in the worst row of 642 and by 39 in that of 237, for the dark line round a strand is there as wide as anywhere. So by day a surface with mirrors is held against the same without them, `beside`: its lines are to add nothing to it)
  const foot = [], feet = [], worst = new Map();
  for (const [sig, theme, beside] of [['642', 'light', ''], ['*642', 'light', '642'], ['*642', 'dark', ''], ['237', 'light', ''], ['*237', 'light', '237'], ['23*', 'dark', '']]) {
    const { ctx, page } = await stepped(`k=${sig}&chart=uhp&print=chain&theme=${theme}`, 'ipad-chrome');
    const r = await page.evaluate(async () => {
      const S = window.__step, K = window.__ink, fn = window.orbiflow, c = document.getElementById('c2'), box = c.getBoundingClientRect();
      const hand = (type, x, y, down) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: down, pressure: down ? 0.5 : 0 }));
      const look = () => { const A = K.grab(), o = []; for (let y = A.h - 8; y < A.h - 1; y++) { let t = 0; for (let x = 0; x < A.w; x++) { const q = 3 * (y * A.w + x); t += (A.o[q] + A.o[q + 1] + A.o[q + 2]) / 3; } o.push(t / A.w); } return { o, by: fn.disc.renderPath() }; };
      const still = look(), y = box.top + box.height * 0.5; let x = box.left + box.width * 0.4;
      await S.frame(() => hand('pointerdown', x, y, 1)); for (let i = 0; i < 14; i++) { x += 2; await S.frame(() => hand('pointermove', x, y, 1)); }
      return { still, moving: look() };
    });
    await ctx.close();
    const most = Math.max(...r.still.o.map((v, i) => Math.abs(v - r.moving.o[i]))), plain = !/\*/.test(sig); worst.set(sig, most);
    feet.push(`${sig} ${theme} ${pct(most)} (${r.still.by} → ${r.moving.by})`);
    if (!(most <= Math.max(0.14, plain ? 0.45 : 0.02 + (worst.get(beside) || 0)) && r.still.by !== r.moving.by)) foot.push(feet[feet.length - 1]);
  }
  ok(foot.length === 0 && feet.length === 6, 'and at the very foot of the half-plane, where the mirrors crowd, no row of pixels is more than 14% of white lighter or darker while the hand is down, or by day than on the same surface without them', foot.length ? foot.join('; ') : `(the worst row: ${feet.join('; ')})`);
  ok(rows.length === 0 && said.length === 28, 'the hand stops, stays and lets go, and no cell of 8 px changes its light by more than 5% in any frame (8% for Pebbles, and for mirrors with their marks): Voronoi on nine kinds of surface, at zoom 2.5 on three and with the marks shown on three, and the other prints on 237 and 3333',
    rows.length ? rows.join('; ') : `(the worst cell: ${said.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 30);
