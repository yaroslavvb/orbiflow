import { section, ok, errors } from '../harness.mjs';
import { ballAt } from '../helpers/ball-at.mjs';
import { ballEven } from '../helpers/ball-light.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- His note of Tue 22 Dec 2026, 12:10 (n-1222-121046, Hub #522), at the laptop, ∗632 on Riemann's sphere. The Quotient, the Pants,
// the Pebbles of a torus and every print while a slider moved were painted there copy by copy on a canvas, and a list of copies
// ends somewhere: a hole, 270 px wide in his picture. A mirror line over the Jets or the Clocks kept its width while its neighbours
// closed in on it: a gray ring, and a hole in it. The painter of one piece has them all now (src/domain-gl.js): the prints
// of fills as families of whole lines (src/flat-law.js), the marks too (src/flat-marks.js), and for the others the piece's
// own mean where its copies can no longer be told apart. What is asked here is asked of the light on the screen.
const HIS = 'k=*632&chart=riemann&print=quotient&marks=0&v=-236.1934513_28.745212_0&ball=-0.92763_-0.3225387_0.1306853_0.1356194&eye=-0.137_0.022_1_0.617&rate=8';
const GROUPS17 = ['o', '2222', '333', '442', '632', '*632', '*442', '*333', '*2222', '2*22', '4*2', '3*3', '22*', '22x', '**', '*x', 'xx'];
const said = (l) => l.even.map((v) => (v === null ? '·' : v.toFixed(2))).join(' ');
/** Every ring that is in the picture has the whole ball's light within `off` of it; and three rings at least are there. */
const isEven = (l, off) => { const seen = l.even.filter((v) => v !== null); return seen.length >= 3 && seen.every((v) => v > 1 - off && v < 1 / (1 - off)); };

section('his note of Tue 22 Dec 2026, 12:10, at ∗632 ("the Riemann sphere doesn\'t go all the way to infinity; there\'s a big hole in there … I need to solve it for the regular quotient visualization"): on Riemann\'s sphere and on the projective disc every print goes on to infinity and is as strong there as anywhere, on every wallpaper, at every zoom and while a slider moves; the marks laid over a print go out there in one even tone; and the ball keeps its shade when it begins to turn', async () => {
  const err0 = errors.length;
  const to = (page, hash, frames = 30) => page.evaluate(async ([h, n]) => { const S = window.__step, f = window.orbiflow; location.hash = h; await S.breathe(); await S.frames(n); await S.breathe(); await S.frames(6); return f.state().sig + ' ' + f.state().print; }, [hash, frames]);

  // -- his view, on the laptop's screen
  const { ctx, page } = await stepped(HIS, 'laptop');
  const his = await ballEven(page);
  ok(his.path === 'domain-gl' && isEven(his, 0.08), 'his view: round infinity the Quotient of ∗632 has the light that it has over the whole ball, within 8 parts in a hundred', `${his.path}; ${said(his)} of it, up to 0.03, 0.06, 0.12, 0.25, 0.45 and 0.8 of the ball's radius from infinity`);

  // -- the prints of fills: every wallpaper, small and large
  {
    const bad = []; let n = 0;
    for (const [print, sigs] of [['quotient', GROUPS17], ['pants', ['2222', '*2222', '2*22']]]) for (const sig of sigs) {
      const shown = await to(page, `k=${sig}&chart=riemann&print=${print}&marks=0&dec=0&ball=${ballAt(0.03)}`, 12);
      // (one that is not whole at zoom 1 is not asked further: by the canvas painter the smallest zoom is minutes of work)
      for (const z of [1, 0.35, 8]) {
        await page.evaluate(async (z) => { window.orbiflow.setZoom(z, true); await window.__step.frames(4); }, z);
        const l = await ballEven(page); n++; if (!(l.path === 'domain-gl' && isEven(l, 0.12))) { bad.push(`${shown} at zoom ${z}: ${l.path}, ${said(l)}`); break; }
      }
    }
    ok(bad.length === 0 && n === 60, 'and so it is for the Quotient of all seventeen wallpapers and the Pants of the three that a cut parts in two, at the zooms 0.35, 1 and 8', bad.length ? `${bad.length} not: ${bad.slice(0, 5).join('; ')}` : `(${n} pictures)`);
  }

  // -- the prints of bands, stones and figures, each on a surface with mirrors, on the pillow and on a torus
  {
    const bad = []; let n = 0;
    for (const print of ['chain', 'pebbles', 'rings', 'ripples', 'weave', 'commas', 'pinwheels', 'drops']) for (const sig of ['*632', '2222', 'o']) for (const marks of [0, 1]) {
      const shown = await to(page, `k=${sig}&chart=riemann&print=${print}&marks=${marks}&dec=0&ball=${ballAt(0.35)}`, 12), l = await ballEven(page); n++;
      if (!(l.path === 'domain-gl' && isEven(l, 0.2))) bad.push(`${shown}, marks ${marks ? 'on' : 'off'}: ${l.path}, ${said(l)}`);
    }
    ok(bad.length === 0 && n === 48, 'the Voronoi, the Pebbles, the Rings, the weaves and the figures too, with the marks and without them: no disc of another tone at infinity', bad.length ? `${bad.length} not: ${bad.slice(0, 5).join('; ')}` : `(${n} pictures)`);
  }

  // -- the marks over a print that has a canvas of its own: what they add to the picture (the Clocks are held at one time)
  {
    const bad = [], all = [], view = (marks) => `k=*632&chart=riemann&print=clocks&dec=0&marks=${marks}&ball=${ballAt(0.35)}`, hold = () => page.evaluate(async () => { window.orbiflow.clocks(1.5); await window.__step.frames(6); });
    await to(page, view(0)); await hold(); await ballEven(page, { keep: true });
    await to(page, view(1)); await hold(); const l = await ballEven(page, { over: true }); all.push(said(l));
    if (!(l.light > 5e-4 && l.even.every((v) => v !== null && v > 0.4 && v < 2.5))) bad.push(`the light that they add is ${(100 * l.light).toFixed(2)}% of white; round infinity ${said(l)} of it`);
    await to(page, view(0)); await hold(); const gone = await ballEven(page, { over: true });
    if (!(Math.abs(gone.light) < 1e-5)) bad.push(`with the marks off again ${(100 * gone.light).toFixed(3)}% of white stays`);
    ok(bad.length === 0, 'the mirrors of ∗632 over the Clocks: their light goes out to infinity without a ring of it and without a hole, and goes with them', bad.length ? bad.join('; ') : `(${all.join('; ')} of what they add on the whole)`);
  }

  // -- and they are exposed where the print under them is: over the Clocks they are laid on what has been through its shutter, and with Draw they go through the pane's in one picture with the lines (since Sun 27 Dec 2026: until then Draw had no shutter on these two charts, and stood sharp with its marks)
  {
    const bad = [], tell = [];
    for (const chart of ['riemann', 'proj']) for (const print of ['clocks', 'draw']) {
      await to(page, `k=*632&chart=${chart}&print=${print}&dec=0&marks=1`);
      const r = await page.evaluate(async () => {
        const S = window.__step, D = window.orbiflow.disc, c = document.getElementById('c2'), b = c.getBoundingClientRect(); let blurred = 0;
        for (let i = 0; i < 12; i++) { await S.frame(() => c.dispatchEvent(new WheelEvent('wheel', { deltaX: 12, deltaY: 16, deltaMode: 0, clientX: b.left + b.width * 0.4, clientY: b.top + b.height * 0.5, bubbles: true, cancelable: true }))); if (i > 3 && D.blurInfo().blurActive) blurred++; }
        const over = D.marksOver(); await S.frames(40); return { blurred, over };
      });
      tell.push(`${print}, ${chart}: ${r.blurred} of 8 frames exposed`);
      if ((print === 'clocks' && !r.over) || r.blurred !== 8) bad.push(tell.at(-1) + (r.over ? '' : ', and no marks lay over it'));
    }
    ok(bad.length === 0, 'the marks over a moving print are exposed as the print is, over the Clocks and over Draw', (bad.length ? bad : tell).join('; '));
  }

  // -- a slider in the hand: a new surface at every step, and the picture is as full
  {
    const bad = [], seen = [];
    for (const [sig, print] of [['*2222', 'quotient'], ['22*', 'chain'], ['o', 'pebbles'], ['*2222', 'pants']]) {
      await to(page, `k=${sig}&chart=riemann&print=${print}&marks=0&dec=0&ball=${ballAt(0.35)}`);
      const moved = await page.evaluate(async () => {
        const S = window.__step, el = document.querySelector('.card input[type=range]'); if (!el) return 0;
        const v0 = Number(el.value), step = (Number(el.max) - Number(el.min)) / 400;
        for (let i = 1; i <= 24; i++) await S.frame(() => { el.value = String(v0 + (v0 > (Number(el.min) + Number(el.max)) / 2 ? -1 : 1) * i * step); el.dispatchEvent(new Event('input', { bubbles: true })); });
        return Math.abs(Number(el.value) - v0);
      });
      const l = await ballEven(page); seen.push(`${sig} ${print}: ${l.path}, ${said(l)}`);
      await page.evaluate(async () => { const el = document.querySelector('.card input[type=range]'); if (el) el.dispatchEvent(new Event('change', { bubbles: true })); await window.__step.frames(20); });
      if (!(moved > 0 && l.path === 'domain-gl' && isEven(l, 0.2))) bad.push(seen.at(-1) + (moved ? '' : ', and no slider was found'));
    }
    ok(bad.length === 0, 'in the middle of a slider\'s way, a new surface at every frame, the Quotient, the Voronoi, a torus\' four-coloured Pebbles and the Pants go on to infinity as they do at rest', bad.length ? bad.join('; ') : `(${seen.join('; ')})`);
  }

  // -- the hand's turn begins and ends, and nothing but the turn changes: the light at the ball's edge, in its four quarters
  {
    const bad = [], tell = [];
    for (const print of ['quotient', 'pebbles']) {
      await to(page, `k=*632&chart=riemann&print=${print}&marks=0&dec=0&ball=${ballAt(0.35)}`);
      const r = await page.evaluate(async () => {
        const S = window.__step, K = window.__ink, f = window.orbiflow, c = document.getElementById('c2'), b = c.getBoundingClientRect(), y = b.top + b.height * 0.5; let x = b.left + b.width * 0.4;
        const hand = (type, down) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: down, pressure: down ? 0.5 : 0 }));
        const edge = () => {
          const g = K.grab(0.5), p = f.paintView(), st = document.getElementById('stage2').getBoundingClientRect(), cx = 0.5 * (p.cx + b.left - st.left), cy = 0.5 * (p.cy + b.top - st.top), rad = 0.5 * p.Rpx, s = [0, 0, 0, 0], n = [0, 0, 0, 0];
          for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) { const u = (i + 0.5 - cx) / rad, v = (cy - j - 0.5) / rad, r2 = u * u + v * v; if (r2 < 0.8 || r2 > 0.94) continue; const q = (u > 0 ? 1 : 0) + (v > 0 ? 2 : 0), k = 3 * (j * g.w + i); s[q] += 0.2126 * g.o[k] + 0.7152 * g.o[k + 1] + 0.0722 * g.o[k + 2]; n[q]++; }
          return s.map((v, q) => v / n[q]);
        };
        await S.frame(() => hand('pointerdown', 1)); for (let i = 0; i < 14; i++) { x += 3; await S.frame(() => hand('pointermove', 1)); }
        const open = !!f.disc.blurInfo().blurActive, moving = edge();
        for (let i = 0; i < 20; i++) await S.frame(() => hand('pointermove', 1));
        await S.frame(() => hand('pointerup', 0)); await S.frames(40);
        return { open, moving, still: edge() };
      });
      const off = r.moving.map((v, q) => v / r.still[q] - 1); tell.push(`${print}: ${off.map((v) => (100 * v).toFixed(1)).join(', ')} parts in a hundred`);
      if (!(r.open && off.every((v) => Math.abs(v) < 0.05))) bad.push(tell.at(-1) + (r.open ? '' : ', and no shutter was open'));
    }
    ok(bad.length === 0, 'and the ball that a hand turns has the shade at its edge that it has at rest', bad.length ? bad.join('; ') : `(the light there, in motion beside rest, ${tell.join('; ')})`);
  }

  // -- the projective disc: infinity is its whole rim
  {
    const bad = []; let n = 0;
    for (const [sig, print] of [['*632', 'quotient'], ['2222', 'quotient'], ['4*2', 'quotient'], ['2222', 'pants'], ['*632', 'chain'], ['o', 'pebbles'], ['2222', 'drops']]) for (const z of [0.6, 1]) {
      const shown = await to(page, `k=${sig}&chart=proj&print=${print}&marks=0&dec=0&z=${z}`, 12), l = await ballEven(page); n++;
      // (the lines lie so close by the rim that halving the picture for the count takes some of their light)
      if (!(l.path === 'domain-gl' && isEven(l, 0.25))) bad.push(`${shown} at zoom ${z}: ${l.path}, ${said(l)}`);
    }
    ok(bad.length === 0 && n === 14, 'on the projective disc, whose rim is infinity, they are as strong along the rim as within', bad.length ? `${bad.length} not: ${bad.slice(0, 5).join('; ')}` : `(${n} pictures)`);
  }
  await ctx.close();
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 90);
