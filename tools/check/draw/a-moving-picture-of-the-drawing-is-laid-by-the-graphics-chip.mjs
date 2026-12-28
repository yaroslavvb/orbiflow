import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { EUCLID_FRIEZES } from '../../../src/euclid-rosette.js';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';
import { marksLight, marksSay, marksStay, steppedForMarks } from '../helpers/marks-light.mjs';

// ---- Draw's moving picture, laid by the graphics chip (Sun 13 Dec 2026) ----
// A moving frame of Draw went by a 2D canvas: painted there, handed to the chip as a picture, and blurred. On his
// Pixel 9 that was 39 pictures a second in Play, with 251 of 322 late (the Clocks on the same view: 14 late), and in
// this Mac's WebKit a frame's drawing took 86 ms. Now the frame is laid by the chip straight into the shutter's
// source (draw-chip.js; draw-prims-gl.js), as the Clocks' is. What must hold is a class and not a view:
//   the picture    on each kind of surface, in its charts, with things that move, a thing that is chosen (its ring is
//                  dashed), lines of ink that hides and of ink that lets the ground through, with the lines laid
//                  from tiles and without: the chip's frame is the canvas's frame of the same moment
//   the motion     at each of his screens, Play and a hand's drag go by the chip, through the pane's shutter or the
//                  print's own, the tiles' pictures are there before the first moving frame, no copy pops, and the
//                  sharp picture is back when the motion ends
//   the rest       where the chip is not asked the page says why, and the canvas lays the frame as before
// tools/draw-sweep.mjs asks the first of these of every chart of twenty-one surfaces.
//
// How far apart two frames may be. The two smooth an edge by different rules, so every edge differs a little, and a
// picture full of thin lines differs in many places by little: with nothing amiss the mean went to 1.6 of 255 on
// ∗532 in Peirce's square, and 1.04 % of the pixels were apart on ∗442 in the projective chart, whose lines thin
// out towards the horizon. What told every fault this section found was a block of 8 by 8 pixels far apart: 194
// where a large copy's lines lay over its neighbours' tiles; 48 to 63 where two strengths of one ink were gathered
// as one; 58 where a cannon's barrel, whose width changes along it, was laid as lumps; 43 where a very wide line
// was laid at its own width and the canvas strokes widths a step apart; 57 to 73 where the canvas itself laid the
// smears of two moving dots over each other, which it does not do to dots that stand. With those mended the
// farthest block is about 20. So the block is the bound that tells, and the other two only keep a frame from
// being another picture altogether.
section('Draw in motion (his note of Sat 12 Dec 2026, 19:51: "It should support both, iPad, the, phone, and the MacBook … the drawing should just work"; his rule of Fri 11 Dec for every print: "I want things to look smooth at 60 Hz no matter what the speed is"): a moving picture of the drawing is laid by the graphics chip, it is the picture the canvas lays, and the sharp one is back when the motion ends', async () => {
  const err0 = errors.length;
  const up = (P) => P.waitForFunction(() => { const d = window.orbiflow.draw(); return d.on && d.drawn > 0; }, null, { timeout: 20000 });
  const act = (P, what, arg) => P.evaluate(([w, a]) => window.orbiflow.drawDo(w, a), [what, arg]);
  const box = (P) => P.evaluate(() => { const r = document.getElementById('drawing').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  // lines by the mouse round the middle of the picture, over what is there
  const lines = async (P, n, alpha, inks) => {
    await P.evaluate((a) => { const o = window.orbiflow; o.drawDo('tool', 'pen'); o.drawDo('set', { alpha: a, sizePx: 5 }); }, alpha);
    const b = await box(P), cx = b.x + b.w / 2, cy = b.y + b.h / 2, R = 0.22 * Math.min(b.w, b.h);
    for (let k = 0; k < n; k++) {
      await act(P, 'ink', inks[k % inks.length]);
      const a0 = k * 1.3;
      await P.mouse.move(cx + R * 0.3 * Math.cos(a0), cy + R * 0.3 * Math.sin(a0));
      await P.mouse.down();
      for (let i = 1; i <= 14; i++) { const a = a0 + i * 0.16, r = R * (0.3 + 0.05 * i); await P.mouse.move(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
      await P.mouse.up();
    }
    await waitFrames(P, 4);
  };
  // a thing stood by a press and a short drag, so many tenths of the picture from its middle: it stays the chosen one
  const stand = async (P, tool, ink, dx, dy) => {
    await act(P, 'tool', tool); await act(P, 'ink', ink);
    const b = await box(P), u = Math.min(b.w, b.h) / 10, x = b.x + b.w / 2 + dx * u, y = b.y + b.h / 2 + dy * u;
    await P.mouse.move(x, y); await P.mouse.down(); await waitFrames(P, 2);
    for (let i = 1; i <= 8; i++) { await P.mouse.move(x + 0.07 * i * u, y + 0.04 * i * u); await waitFrames(P, 1); }
    await P.mouse.up(); await waitFrames(P, 3);
  };
  // this moment's frame by the canvas and by the chip (draw-beside.js): how far apart the two pictures are
  const beside = (P) => P.evaluate(async () => {
    const o = window.orbiflow, b = await o.drawDo('beside'), d = o.draw();
    return b ? { ok: !!b.ok, why: b.why || '', mean: b.mean || 0, over: b.over || 0, block: b.block ? b.block.most : 0, tiles: !!(b.mesh && b.mesh.tiles), regions: (b.mesh && b.mesh.regions) || 0, caps: (b.mesh && b.mesh.caps) || 0, tris: (b.mesh && b.mesh.tris) || 0, picked: !!(d.ui && d.ui.picked), things: d.ui ? d.ui.wheels + d.ui.cannons + d.ui.pulses : 0, lines: d.ui ? d.ui.strokes : 0 } : null;
  });
  const near = (b) => b && b.ok && b.block < 40 && b.mean < 2.5 && b.over < 0.03;
  const say = (r) => `${r.sig} ${r.chart}, ${r.kind}: ${!r.b ? 'no answer' : r.b.ok ? `mean ${r.b.mean.toFixed(2)} of 255, a block of 8 by 8 at most ${r.b.block.toFixed(1)}, ${(100 * r.b.over).toFixed(2)} % of the pixels apart${r.b.tiles ? `, from tiles${r.b.regions ? ` with ${r.b.regions} copies cut along their rims` : ''}` : ''}` : `not laid (${r.b.why})`}`;

  // -- the picture: the chip's frame beside the canvas's
  const KINDS = ['things that move', 'a thing chosen', 'lines that hide', 'lines that let the ground through'];
  const rows = [];
  {
    const device = pickDevices('laptop')[0];
    for (const [sig, charts] of [['*237', ['disc', 'uhp', 'klein']], ['*632', ['plane']], ['2222', ['plane']], ['*532', ['globe', 'stereo', 'peirce']]]) {
      const { ctx, page: P } = await openBare(contextOf(device), `k=${encodeURIComponent(sig)}&print=draw&marks=0`);
      await up(P); await rest(P);
      for (const kind of KINDS) {
        // (the first drawing a surface comes with: a wheel, a cannon and a short line. Then a pulse, which stays the
        // chosen thing; then five lines over them all; then other lines alone, with a wheel, in ink at 0.55)
        if (kind === KINDS[0]) await act(P, 'tool', 'hand');
        if (kind === KINDS[1]) await stand(P, 'pulse', 'c2', 1.6, -1.4);
        if (kind === KINDS[2]) { await act(P, 'tool', 'hand'); await lines(P, 5, 1, ['c0', 'c1', 'c2', 'c3', 'c4']); await act(P, 'tool', 'hand'); }
        if (kind === KINDS[3]) { await act(P, 'clear'); await lines(P, 5, 0.55, ['c0', 'c1', 'c2', 'c3', 'c4']); await stand(P, 'wheel', 'c0', -1.5, -1.3); await act(P, 'tool', 'hand'); }
        for (const chart of charts) {
          await P.evaluate((c) => window.orbiflow.setChart(c), chart);
          await P.waitForTimeout(450);
          const b = await beside(P);
          rows.push({ sig, chart, kind, b });
        }
        await P.evaluate((c) => window.orbiflow.setChart(c), charts[0]);
        await P.waitForTimeout(300);
      }
      await ctx.close();
    }
  }
  const sheer = rows.filter((r) => r.kind === KINDS[3]), firm = rows.filter((r) => r.kind !== KINDS[3]);
  const far = (list) => { const f = list.filter((r) => r.b && r.b.ok).sort((a, b) => b.b.block - a.b.block)[0]; return f ? say(f) : 'none laid'; };
  ok(rows.length === 32 && firm.every((r) => near(r.b)) && firm.filter((r) => r.b.tiles).length >= 3 && firm.filter((r) => !r.b.tiles).length >= 12
      && rows.filter((r) => r.kind === KINDS[0]).every((r) => r.b.things >= 2 && r.b.tris + r.b.caps > 50) && rows.filter((r) => r.kind === KINDS[1]).every((r) => r.b.picked && r.b.things >= 3),
    'the chip\'s frame is the canvas\'s frame of the same moment, with the things that move, with one of them chosen (its dashed ring is in both), and with five lines of ink that hides over them, laid from tiles where the copies are many and line by line where they are few: on ∗237 in Poincaré\'s disc, the half-plane and Klein\'s disc, on ∗632 and 2222 in the plane, and on ∗532 on the globe, in the stereographic chart and in Peirce\'s square',
    firm.filter((r) => !near(r.b)).map(say).slice(0, 6).join('; ') || `(${firm.length} frames; the farthest: ${far(firm)}; ${firm.filter((r) => r.b.tiles).length} of them from tiles)`);
  ok(sheer.length === 8 && sheer.every((r) => near(r.b)) && sheer.some((r) => r.b.tiles) && sheer.some((r) => !r.b.tiles),
    'ink that lets the ground through is the canvas\'s too, line by line and from tiles, with a wheel that turns in it: every pixel has that ink once, as the canvas lays it, and the chip is asked in every one of these charts',
    sheer.filter((r) => !near(r.b)).map(say).slice(0, 4).join('; ') || `(${sheer.length} frames, ${sheer.filter((r) => r.b.tiles).length} from tiles; the farthest: ${far(sheer)})`);
  // (where most copies are laid from tiles and some are too large for one, those are laid line by line and kept
  // to their own rims: in the half-plane, whose copies grow without end towards the top)
  const cut = rows.filter((r) => r.b && r.b.ok && r.b.tiles && r.b.regions > 0);
  ok(cut.some((r) => r.kind === KINDS[2]) && cut.some((r) => r.kind === KINDS[3]) && cut.every((r) => near(r.b)),
    'and where a copy is too large for a tile among copies that have one, its lines are laid by themselves and end at its own rim, in ink that hides and in ink that lets the ground through: no line of it lies over a neighbour\'s tile',
    cut.length ? `(${cut.map((r) => `${r.sig} ${r.chart}, ${r.kind}: ${r.b.regions} copies, a block at most ${r.b.block.toFixed(1)}`).slice(0, 4).join('; ')})` : `no frame had such a copy (${rows.filter((r) => r.b && r.b.tiles).map((r) => `${r.sig} ${r.chart}, ${r.kind}`).join('; ')})`);

  // -- the motion, at each of his screens: Play, and a hand's drag, by the chip; then the sharp picture
  const look = (P) => P.evaluate(() => {
    const o = window.orbiflow, d = o.draw(), f = o.fidelity.get(), m = d.mesh || {}, cv = document.getElementById('drawing');
    let ink = -1;
    try {
      const g = cv.getContext('2d'), w = cv.width, h = cv.height, px = g.getImageData(Math.floor(w / 4), Math.floor(h / 4), Math.floor(w / 2), Math.floor(h / 2)).data;
      ink = 0;
      for (let i = 3; i < px.length; i += 64) if (px[i] > 24) ink++;
    } catch { ink = -2; }
    // (each pop the page keeps, and whether the two looks it compared both went through a shutter)
    const ev = (f.events || []).map((e) => ({ seq: e.seq, blurred: e.renderPathFrom === '2d-blur' && e.renderPathTo === '2d-blur' }));
    return { shutter: d.shutter || '', baked: !!d.baked, on: !!m.on, why: m.why || '', chip: m.frames || 0, canvas: m.byCanvas || 0, makes: m.tileMakes || 0, warmed: !!m.warmed, tiles: !!m.tiles, tilesOn: !!(d.tiles && d.tiles.on), pops: typeof f.pops === 'number' ? f.pops : (f.pops && f.pops.count) || 0, seq: ev.length ? ev[ev.length - 1].seq : 0, ev, ink, moving: !!o.state().moving };
  });
  // The pops of the hand-over to the sharp picture and of the picture at rest after it: those counted since `a` that
  // are not between two looks through a shutter (one the page no longer keeps is counted). After a release the globe
  // coasts for up to a second, and such a pop is the motion's own: a late frame's longer step, which a machine with
  // ten browsers at work has in one drag of six (∗532's globe at the wide frame, 30 rounds of Play and this drag,
  // Mon 14 Dec 2026: 5 pops, every one between two such looks, in the drag or in the coast; none at the hand-over,
  // none at rest, none in Play). Those are the pane's on the sphere, under the Clocks as under Draw: QUEUE.md.
  const popsAtRest = (a, b) => { const since = b.ev.filter((e) => e.seq > a.seq); return since.filter((e) => !e.blurred).length + Math.max(0, (b.pops - a.pops) - since.length); };
  // (Play until so many more frames went through a shutter, by the chip or by the canvas; what the page said then; stopped, and at rest)
  const play = async (P, n = 8) => {
    const a = await look(P);
    await P.evaluate(() => window.orbiflow.goOn(true));
    await P.waitForFunction(([c, k]) => { const m = window.orbiflow.draw().mesh || {}; return (m.frames || 0) + (m.byCanvas || 0) >= c + k; }, [a.chip + a.canvas, n], { timeout: 20000 }).catch(() => null);
    const mid = await look(P);
    await P.evaluate(() => window.orbiflow.goOn(false));
    await rest(P);
    await P.waitForFunction(() => !window.orbiflow.draw().baked, null, { timeout: 8000 }).catch(() => null);
    await waitFrames(P, 3);
    return { a, mid, end: await look(P) };
  };
  // (a drag of the picture with the hand, to and fro along a slanted line, a step of 24 px a frame)
  const drag = async (P, frames = 20) => {
    await act(P, 'tool', 'hand');
    const b = await box(P), small = Math.min(b.w, b.h), cx = b.x + b.w / 2 - 0.12 * small, cy = b.y + b.h / 2 - 0.1 * small, step = 24;
    const per = Math.max(3, Math.min(14, Math.floor((0.33 * small) / step))), a = await look(P);
    // (which shutter, read after every step: the step at which the hand turns back moves the picture by nothing,
    // and the frame after it goes through none)
    let through = 0;
    const seen = new Set();
    await P.mouse.move(cx, cy); await P.mouse.down();
    for (let i = 1; i <= frames; i++) {
      const leg = Math.floor((i - 1) / per), k = (i - 1) % per + 1, off = leg % 2 ? per - k : k;
      await P.mouse.move(cx + step * off * 0.86, cy + step * off * 0.5); await waitFrames(P, 1);
      const sh = await P.evaluate(() => window.orbiflow.draw().shutter);
      if (sh !== '') { through++; seen.add(sh); }
    }
    const mid = await look(P);
    await P.mouse.up();
    await rest(P);
    await P.waitForFunction(() => !window.orbiflow.draw().baked, null, { timeout: 8000 }).catch(() => null);
    await waitFrames(P, 3);
    return { a, mid, end: await look(P), through, frames, seen: Array.from(seen) };
  };
  const VIEWS = [['*237', 'disc', 'pane'], ['*532', 'globe', 'own'], ['2222', 'plane', 'pane']];
  const ONSET = 2;
  const moved = [], cold = [], blunt = [], told = [];
  let runs = 0, byChip = 0, withTiles = 0;
  for (const device of pickDevices('all')) {
    for (const [sig, chart, shutter] of VIEWS) {
      // (the plane at the laptop and at one phone: its shutter is the pane's, as the disc's is)
      if (sig === '2222' && !['laptop', 'pixel-9'].includes(device.id)) continue;
      const { ctx, page: P } = await openBare(contextOf(device), `k=${encodeURIComponent(sig)}&print=draw&marks=0&chart=${chart}&rate=16`);
      await up(P); await rest(P);
      // (on ∗237 five lines over the drawing the surface comes with: 1400 copies of them are laid from tiles)
      if (sig === '*237') { await lines(P, 5, 1, ['c0', 'c1', 'c2', 'c3', 'c4']); await act(P, 'tool', 'hand'); await rest(P); }
      // (the chip's part is made ready while the picture stands, 300 ms after it last changed)
      await P.waitForFunction(() => (window.orbiflow.draw().mesh || {}).warmed, null, { timeout: 8000 }).catch(() => null);
      const at = `${device.id} ${sig} ${chart}`;
      const p = await play(P);
      runs++;
      const chipFrames = p.mid.chip - p.a.chip, canvasFrames = p.mid.canvas - p.a.canvas;
      // (a frame or two as the motion begins are the pane's: while the picture has moved a pixel and a half or
      // less it does not blur, and asks the canvas for the print as it asks for every other, disc.js)
      if (chipFrames > 0 && canvasFrames <= ONSET) byChip++;
      if (p.mid.tiles) withTiles++;
      if (!(chipFrames >= 6 && canvasFrames <= ONSET && p.mid.on && p.mid.shutter === shutter)) moved.push(`${at}, Play: ${chipFrames} frames by the chip and ${canvasFrames} by the canvas, through ${p.mid.shutter ? `the ${p.mid.shutter === 'own' ? 'print\'s own' : 'pane\'s'} shutter` : 'no shutter'}${p.mid.why ? ` (${p.mid.why})` : ''}`);
      // (the pops are counted from the last frame of the hand on, and those of the motion that goes on are left out:
      // popsAtRest, above)
      if (!(p.a.warmed && p.mid.makes === p.a.makes)) cold.push(`${at}: ${p.a.warmed ? 'ready' : 'not ready'} before Play, ${p.mid.makes - p.a.makes} of the tiles' pictures made in it`);
      if (!(!p.end.baked && p.end.shutter === '' && p.end.ink > 0 && popsAtRest(p.mid, p.end) === 0)) blunt.push(`${at}, after Play: ${p.end.baked ? 'the shutter\'s picture still up' : 'sharp'}, ink at ${p.end.ink} places, ${popsAtRest(p.mid, p.end)} pops at the hand-over or after it (${p.end.pops - p.mid.pops} in all)`);
      const d = await drag(P);
      const dChip = d.mid.chip - d.a.chip, dCanvas = d.mid.canvas - d.a.canvas;
      // (a good part of the frames, not most: on a machine with ten browsers at work a frame that is late goes without a shutter)
      if (!(dChip >= 0.3 * d.frames && dCanvas <= ONSET && d.seen.length === 1 && d.seen[0] === shutter)) moved.push(`${at}, a drag of ${d.frames} steps: ${dChip} frames by the chip and ${dCanvas} by the canvas, through ${d.seen.length ? d.seen.map((x) => (x === 'own' ? 'the print\'s own shutter' : 'the pane\'s')).join(' and ') : 'no shutter'} after ${d.through} of the steps${d.mid.why ? ` (${d.mid.why})` : ''}`);
      if (!(!d.end.baked && d.end.shutter === '' && d.end.ink > 0 && popsAtRest(d.mid, d.end) === 0)) blunt.push(`${at}, after a drag: ${d.end.baked ? 'the shutter\'s picture still up' : 'sharp'}, ink at ${d.end.ink} places, ${popsAtRest(d.mid, d.end)} pops at the hand-over or after it (${d.end.pops - d.mid.pops} in all)`);
      if (device.id === 'laptop' && sig === '*237') {
        // -- the rest: asked not to, the page lays the frame by the canvas and says why; asked again, by the chip
        await act(P, 'mesh', 'off');
        const off = await play(P);
        await act(P, 'mesh', 'auto');
        const on = await play(P);
        told.push(`asked not to: ${off.mid.canvas - off.a.canvas} frames by the canvas, ${off.mid.chip - off.a.chip} by the chip, "${off.mid.why}", through ${off.mid.shutter || 'no shutter'}; asked again: ${on.mid.chip - on.a.chip} by the chip, ${on.mid.canvas - on.a.canvas} by the canvas`);
        if (!(off.mid.canvas - off.a.canvas >= 6 && off.mid.chip === off.a.chip && off.mid.why === 'off' && off.mid.shutter === 'pane' && !off.end.baked && off.end.ink > 0 && on.mid.chip - on.a.chip >= 6 && on.mid.canvas - on.a.canvas <= ONSET)) told.push('FAIL');
      }
      await ctx.close();
    }
  }
  ok(moved.length === 0 && runs >= 20 && byChip === runs && withTiles >= 9, 'at each of his screens, the laptop, the iPad and both phones, in their own windows and in Spacesheep\'s frame, Play at 16 times and a hand\'s drag of the picture go by the chip (but for a frame or two as the motion begins, which the pane does not blur): through the pane\'s shutter in Poincaré\'s disc and in the plane, through the print\'s own on the globe',
    moved.length ? moved.slice(0, 6).join('; ') : `(${runs} views at ${pickDevices('all').length} screens; ${withTiles} of them with the lines from tiles)`);
  ok(cold.length === 0, 'the chip\'s part is ready before the first moving frame: the shutter\'s own pictures of the tiles are made while the picture stands, and none in a frame of the motion', cold.slice(0, 6).join('; '));
  ok(blunt.length === 0, 'and when the motion ends the sharp picture is back on the print\'s own canvas, with no copy popped', blunt.slice(0, 6).join('; '));
  ok(told.length === 1, 'where the chip is not asked, the canvas lays the frame as before, through the same shutter, and the page says why', told.join('; '));
  ok(errors.length === err0, 'and nothing is logged', errors.slice(err0, err0 + 3).join(' | '));
}, 34);

// n-1214-223634. The pane blurs a ring by a rotation about its centre.
// The source is already in ring coordinates. Check all friezes, the
// other prints using the same shutter, and both routes back to canvas.
section('Frieze ring in motion keeps the full Draw picture through Play and back to rest', async () => {
  const err0 = errors.length;
  const device = pickDevices('laptop')[0];
  const play = async (page, print) => {
    const result = await page.evaluate(async (print) => {
      const o = window.orbiflow, draw = print === 'draw';
      const view = () => draw ? o.draw() : o.clocks();
      const first = view().mesh, scales = new Set();
      o.goOn(true);
      for (let i = 0; i < 14; i++) {
        await new Promise(requestAnimationFrame);
        if (view().baked) scales.add(o.fidelity.get().drsScale);
      }
      const v = view(), m = v.mesh;
      const mid = {
        print: o.state().print, chart: o.state().chart, shutter: v.shutter, drawn: v.drawn, scales: [...scales],
        chip: draw ? m.frames - first.frames : m,
        canvas: draw ? m.byCanvas - first.byCanvas : 0,
        marks: o.marksShown(),
      };
      o.goOn(false);
      return mid;
    }, print);
    await rest(page);
    await waitFrames(page, 3);
    return { ...result, sharp: await page.evaluate((p) => {
      const o = window.orbiflow, d = p === 'draw' ? o.draw() : o.clocks();
      return !d.baked && d.drawn > 0;
    }, print) };
  };
  const full = r => r.shutter === 'pane' && r.drawn > 0 && r.sharp &&
    r.scales.length === 1 && r.scales[0] === 1 && r.chip && !r.canvas;
  for (const [print, ids] of [['draw', EUCLID_FRIEZES], ['clocks', ['22i']], ['scrolls', ['22i']]]) {
    for (const id of ids) {
      const hash = `k=${encodeURIComponent(id)}&chart=ring&print=${print}&marks=0&rate=16&tc=t2.1.1&v=-6.6747822_0_0`;
      const { ctx, page } = await openBare(contextOf(device), hash);
      try {
        await rest(page);
        await page.evaluate(() => window.orbiflow.waitShaders());   // (the chip's part is begun by the first picture at rest, and is there a tenth of a second later)
        if (print === 'draw') {
          const b = await page.evaluate(async () => {
            const b = await window.orbiflow.drawDo('beside');
            return b && { ok: b.ok, mean: b.mean, over: b.over, block: b.block?.most };
          });
          ok(b?.ok && b.mean < 2.5 && b.over < 0.03 && b.block < 40,
            `${id} ring has the same ink on the chip and canvas`, JSON.stringify(b));
        }
        const r = await play(page, print);
        ok(r.print === print && r.chart === 'ring' && !!full(r),
          `${id} ${print} keeps full resolution under the shutter and returns sharp`, JSON.stringify(r));
        if (id !== '22i' || print !== 'draw') continue;
        // (the generators go through the ring's shutter with the drawing, both laid by the chip, since Fri 18 Dec 2026: disc.js,
        // meshRing, for his note of Sat 12 Dec, 18:13, on a ring that skipped and ghosted as it span. Until then a frame with them was painted on
        // a canvas and handed over. That they are in it is read from the picture, below)
        await page.evaluate(() => window.orbiflow.setMarks(true));
        await waitFrames(page, 3);
        const marked = await play(page, print);
        ok(!marked.marks.off && marked.marks.cones > 0 && marked.marks.lines > 0 && !!full(marked) && marked.chip >= 6,
          'with the generators shown the chip lays the ring too, at full resolution, and it comes back sharp', JSON.stringify(marked));
        await page.evaluate(() => {
          window.orbiflow.setMarks(false);
          window.orbiflow.drawDo('mesh', 'off');
        });
        await waitFrames(page, 3);
        const off = await play(page, print);
        ok(off.marks.off && off.canvas >= 6 && !off.chip && off.shutter === 'pane' && off.sharp,
          'the canvas fallback still turns and comes to rest', JSON.stringify(off));
      } finally { await ctx.close(); }
    }
  }
  {
    // (each of the three prints that go through this shutter; and nothing of it is counted as a pop. From 25 to 27 Dec 2026 the page counted one at every start of Play here, for its look at a moving ring
    // had not the tint that lies beyond the strip, on the canvas over it: src/meter-probes.js, layRingTint)
    const view = (print) => `k=22i&chart=ring&print=${print}&rate=4`, { ctx, page } = await steppedForMarks(view('draw'), device.id), rows = [];
    for (const [print, hand] of [['draw', 'play'], ['draw', 'wheel'], ['clocks', 'play'], ['scrolls', 'play']]) rows.push([`${print}, ${hand}`, await marksLight(page, view(print), hand, { strip: true })]);
    await ctx.close();
    ok(rows.every(([, r]) => marksStay(r)), 'and the generators are in the moving ring, in Draw, the Clocks and the Scrolls, under Play and under two fingers: they add to it 0.75 to 1.4 of the light that they add at rest, and no pop is counted', rows.map(([what, r]) => marksSay(what, r)).join('; '));
  }
  ok(errors.length === err0, 'the ring checks have no browser errors', errors.slice(err0, err0 + 3).join(' | '));
}, 14);
