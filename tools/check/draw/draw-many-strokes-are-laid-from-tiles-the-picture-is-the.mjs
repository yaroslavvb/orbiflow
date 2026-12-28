import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';
import { middleOf } from '../helpers/middle-of.mjs';

// ---- Draw's strokes from tiles (Sun 13 Dec 2026) ----
// A frame of Draw cost the copies times the parts its strokes are kept in: on ∗237 six short strokes were 88 000
// lines and 55 ms a frame while the pattern played, and a dozen stopped the page. The strokes round one piece are
// painted once now (a tile for each value) and the graphics chip lays the tile into every copy (src/draw-tile.js).
// Here: that picture is the painter's own, in the middle of the picture where no walk of copies ends, on the
// charts that keep angles, for ink that hides and for ink that lets the ground through, with colours and without;
// which way the page takes by itself; and that a line of half-strong ink is nowhere stronger than half (it was
// stroked in widths a step apart, each step a path, and where two paths met it showed twice as strong: a bead).
// The strokes go round the picture's own middle, and the picture is read round that. On a wide window a disc has stood
// beside the controls since Wed 16 Dec 2026 (n-1213-090329), 180 px from the middle of the canvas: round that one the
// reading went out to the disc's rim, and 3,675 px of ∗237 were off there. Round the picture's own middle none is.
section('Draw: many strokes are laid from tiles, the picture is the painter\'s own, and ink that lets the ground through is nowhere twice as strong (his ask of Sat 12 Dec 2026, 21:20: "I want to add a new draw layer and draw on the Orbiflow directly")', async () => {
  const err0 = errors.length;
  const device = pickDevices('laptop')[0];
  const strokes = async (P, n, alpha, inks) => {
    await P.evaluate((a) => { const o = window.orbiflow; o.drawDo('clear'); o.drawDo('tool', 'pen'); o.drawDo('set', { alpha: a, sizePx: 5 }); }, alpha);
    const R = 0.22 * (await P.evaluate(() => { const r = document.getElementById('drawing').getBoundingClientRect(); return Math.min(r.width, r.height); })), [cx, cy] = await middleOf(P);
    for (let k = 0; k < n; k++) {
      await P.evaluate((i) => window.orbiflow.drawDo('ink', i), inks[k % inks.length]);
      const a0 = k * 1.3;
      await P.mouse.move(cx + R * 0.3 * Math.cos(a0), cy + R * 0.3 * Math.sin(a0));
      await P.mouse.down();
      for (let i = 1; i <= 14; i++) { const a = a0 + i * 0.16, r = R * (0.3 + 0.05 * i); await P.mouse.move(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
      await P.mouse.up();
    }
    await waitFrames(P, 4);
  };
  // (the print's own canvas with the strokes laid stroke by stroke, and from tiles: how far the two are apart)
  const compare = (P) => P.evaluate(async () => {
    const o = window.orbiflow, c = document.getElementById('drawing'), w = c.width, h = c.height;
    const read = () => { const t = document.createElement('canvas'); t.width = w; t.height = h; const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0); return g.getImageData(0, 0, w, h).data; };
    const wait = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    o.drawDo('tiles', 'off'); o.draw(0.37); await wait();
    const a = read(), da = o.draw();
    o.drawDo('tiles', 'on'); o.draw(0.37); await wait();
    await o.waitShaders(); o.draw(0.37); await wait();     // (the first to ask for the tiles has their programs made)
    const b = read(), db = o.draw();
    o.drawDo('tiles', 'auto'); o.draw(0.37); await wait();
    const dc = o.draw();
    // (ink as it is laid on the ground: each colour times its strength; the mean of each over 3 × 3 pixels, which
    // a line's edge a part of a pixel off does not change)
    const val = (d, i, ch) => (ch === 3 ? d[4 * i + 3] / 255 : (d[4 * i + ch] * d[4 * i + 3]) / 65025);
    let sumA = 0, sumB = 0, maxA = 0, maxB = 0, mid = 0, mid35 = 0, worst = 0;
    const view = o.paintView(), pane = document.getElementById('c2').getBoundingClientRect(), box = c.getBoundingClientRect(), k = w / box.width;
    const cxm = (pane.left + view.cx - box.left) * k, cym = (pane.top + view.cy - box.top) * k, rm2 = (0.3 * Math.min(w, h)) ** 2;
    for (let i = 0; i < w * h; i++) { sumA += a[4 * i + 3]; sumB += b[4 * i + 3]; if (a[4 * i + 3] > maxA) maxA = a[4 * i + 3]; if (b[4 * i + 3] > maxB) maxB = b[4 * i + 3]; }
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if ((x - cxm) * (x - cxm) + (y - cym) * (y - cym) >= rm2) continue;
      const i = y * w + x;
      if (a[4 * i + 3] > 8 || b[4 * i + 3] > 8) mid++;
      if (Math.abs(a[4 * i + 3] - b[4 * i + 3]) < 26 && Math.abs(a[4 * i] - b[4 * i]) < 26 && Math.abs(a[4 * i + 1] - b[4 * i + 1]) < 26 && Math.abs(a[4 * i + 2] - b[4 * i + 2]) < 26) continue;
      let m = 0;
      for (let ch = 0; ch < 4; ch++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = (y + dy) * w + x + dx; s += val(a, j, ch) - val(b, j, ch); }
        m = Math.max(m, Math.abs(s) / 9);
      }
      if (m > 0.35) mid35++;
      if (m > worst) worst = m;
    }
    const tl = db.tiles || {}, au = dc.tiles || {};
    return { on: !!tl.on, why: tl.why || '', laid: tl.laid || 0, cut: tl.cut || 0, left: (tl.plain || 0) + (tl.away || 0) + (tl.hidden || 0), layers: tl.layers || 0, sum: sumB / Math.max(1, sumA), maxA: maxA / 255, maxB: maxB / 255, mid, mid35, worst, primsOff: da.prims, primsOn: db.prims, copies: db.drawn, auto: !!au.on, autoWhy: au.why || '', autoPrims: dc.prims };
  });
  const colours = (P) => P.evaluate(async () => {
    const o = window.orbiflow;
    for (const text of ['c2.1', 'c2.0.1', 'c2.1.1', 'c2.1.1.1', 'c2.0.0.1', 'c3.1', 'c3.0.1', 'c3.1.1']) { o.tc(text); await new Promise((r) => setTimeout(r, 260)); const a = o.tc(); if (a.n > 1 && !(a.info && a.info.problem)) return a.n; }
    o.tc('');
    return 0;
  });
  const rows = [], beads = [];
  let auto = '', sphere = '', few = '', lost = '';
  for (const [sig, charts] of [['*632', ['plane']], ['*237', ['disc', 'uhp']], ['2222', ['plane']]]) {
    const { ctx, page: P } = await openBare(contextOf(device), `k=${encodeURIComponent(sig)}&print=draw`);
    await P.waitForFunction(() => { const d = window.orbiflow.draw(); return d.on && d.drawn > 0; }, null, { timeout: 15000 });
    await rest(P);
    for (const kind of ['hides', 'sheer', 'sheer in colours']) {
      await strokes(P, 5, kind === 'hides' ? 1 : 0.55, ['c0', 'c1', 'c2', 'c3', 'c4']);
      const n = kind === 'sheer in colours' ? await colours(P) : 1;
      for (const chart of charts) {
        await P.evaluate((c) => window.orbiflow.setChart(c), chart);
        await P.waitForTimeout(500);
        rows.push({ sig, chart, kind, n, ...(await compare(P)) });
      }
      if (n > 1) await P.evaluate(() => window.orbiflow.tc(''));
      await P.evaluate((c) => window.orbiflow.setChart(c), charts[0]);
      await P.waitForTimeout(300);
    }
    if (sig === '*237') {
      // one line of ink half as strong, in the half-plane, where a line is three times as wide at one end of a copy as at the other
      await strokes(P, 1, 0.5, ['c1']);
      await P.evaluate(() => window.orbiflow.setChart('uhp'));
      await P.waitForTimeout(500);
      const r = await compare(P);
      beads.push(`painter ${r.maxA.toFixed(2)}, tiles ${r.maxB.toFixed(2)} (the tiles ${r.on ? 'on' : 'off: ' + r.why})`);
      if (!(r.on && r.maxA > 0.4 && r.maxA <= 0.57 && r.maxB > 0.4 && r.maxB <= 0.57)) beads.push('FAIL');
      // and by itself the page lays this surface's strokes from tiles, from the first of them
      auto = `one line on ∗237: ${r.auto ? 'tiles' : 'the painter (' + r.autoWhy + ')'}, ${r.autoPrims} lines a frame where the painter lays ${r.primsOff}`;
      if (!(r.auto && r.autoPrims < 0.2 * r.primsOff)) auto += ' FAIL';
      // and when the chip loses its pictures, as it does when a tab is put away on a phone or an iPad, they are made
      // anew as soon as it has them back: until Mon 14 Dec 2026 the painter then laid every stroke until the drawing
      // next changed
      const back = await P.evaluate(async () => {
        const o = window.orbiflow, wait = (n) => new Promise((res) => { let i = 0; const f = () => (++i >= n ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); });
        o.drawDo('tiles', 'auto'); o.draw(0.37); await wait(3);
        const before = o.draw().tiles, made0 = before ? before.madeIn : null;
        const took = o.drawDo('tiles', 'lose');
        await wait(2);
        o.draw(0.371); await wait(2);
        const during = o.draw().tiles;
        let after = null, frames = 0;
        for (; frames < 120; frames += 2) { o.draw(0.372 + 1e-4 * frames); await wait(2); after = o.draw().tiles; if (after && after.on) break; }
        return { before: !!(before && before.on), took, during: during ? (during.on ? 'tiles' : `the painter (${during.why})`) : '?', after: !!(after && after.on), why: after ? after.why || '' : '', frames, made0 };
      });
      lost = `the chip's pictures taken away on ∗237 (${back.took}): tiles ${back.before ? 'before' : 'NOT before'}; ${back.during} the frame after; ${back.after ? `tiles again within ${back.frames + 2} frames` : `the painter still (${back.why}) after ${back.frames} frames`}`;
      if (!(back.before && back.took === 'lost' && back.after)) lost += ' FAIL';
    }
    if (sig === '*632') {
      await strokes(P, 1, 1, ['c1']);
      const r = await compare(P);
      few = `one line on ∗632: ${r.auto ? 'tiles' : 'the painter (' + r.autoWhy + ')'}`;
      if (r.auto) few += ' FAIL';
    }
    await ctx.close();
  }
  {
    const { ctx, page: P } = await openBare(contextOf(device), 'k=*532&print=draw');
    await P.waitForFunction(() => { const d = window.orbiflow.draw(); return d.on && d.drawn > 0; }, null, { timeout: 15000 });
    await rest(P);
    await strokes(P, 12, 1, ['c0', 'c1', 'c2', 'c3', 'c4']);
    const d = await P.evaluate(async () => { const o = window.orbiflow; o.drawDo('tiles', 'auto'); o.draw(0.37); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return o.draw(); });
    sphere = `a dozen lines on ∗532: ${d.tiles && d.tiles.on ? 'tiles' : 'the painter (' + ((d.tiles && d.tiles.why) || '') + ')'}, ${d.prims} lines a frame`;
    if (d.tiles && d.tiles.on) sphere += ' FAIL';
    await ctx.close();
  }
  const say = (r) => `${r.sig} ${r.chart}, ink that ${r.kind}${r.n > 1 ? ` (${r.n})` : ''}: ${r.on ? `${r.laid} copies from tiles${r.cut ? `, ${r.cut} by the painter` : ''}` : `NO TILES (${r.why})`}, ink ${r.sum.toFixed(3)} of the painter's, ${r.mid35} of ${r.mid} px of the middle off, worst ${r.worst.toFixed(2)}`;
  // (every copy is laid once: by the chip, or by the painter, which takes the ones too large for a tile, or not at
  // all, where it is off the picture. Where the copies are many, nine in ten are the chip's. On 2222 they are 39, and
  // with two values to a tile each is larger than a tile holds sharply: the painter lays them all, and that is right.)
  const served = (r) => r.on && r.laid + r.cut + r.left === r.copies && (r.copies < 100 || (r.laid > 0.9 * r.copies && r.primsOn < 0.3 * r.primsOff));
  ok(rows.length === 12 && rows.every(served) && rows.filter((r) => r.copies >= 100).length === 9, 'asked for, the tiles lay the strokes on the plane, in Poincaré\'s disc and in the half-plane: where the copies are many, nine in ten are the graphics chip\'s; the painter is left the few that are too large for a tile, and every copy is laid once',
    rows.filter((r) => !served(r)).concat(rows.filter((r) => r.kind === 'hides')).map((r) => `${r.sig} ${r.chart}, ink that ${r.kind}: ${r.on ? `${r.laid} of ${r.copies} from tiles, ${r.cut} by the painter, ${r.left} not shown; ${r.primsOn} lines for ${r.primsOff}` : `no tiles (${r.why})`}`).slice(0, 6).join('; '));
  ok(rows.every((r) => Math.abs(r.sum - 1) < 0.03 && r.mid > 20000 && r.mid35 <= Math.max(12, 4e-4 * r.mid)), 'and the picture is the painter\'s: as much ink within three parts in a hundred, and in the middle of the picture next to no pixel whose surroundings differ by more than a third',
    rows.filter((r) => !(Math.abs(r.sum - 1) < 0.03 && r.mid35 <= Math.max(12, 4e-4 * r.mid))).map(say).slice(0, 5).join('; ') || rows.map(say).slice(0, 4).join('; '));
  ok(rows.filter((r) => r.kind === 'sheer in colours').every((r) => r.n > 1 && r.layers === r.n), 'with colours given out to the copies there is a tile for each value', rows.filter((r) => r.kind === 'sheer in colours').map((r) => `${r.sig} ${r.chart}: ${r.n} colours, ${r.layers} tiles`).join('; '));
  ok(beads.length === 1, 'a line of ink half as strong is nowhere stronger than half, where the half-plane shows it three times as wide at one end of a copy as at the other: by the painter and from the tiles', beads.join('; '));
  ok(!/FAIL/.test(auto) && !/FAIL/.test(few) && !/FAIL/.test(sphere) && auto && few && sphere, 'by itself the page takes the tiles where the copies times the strokes\' parts are many (∗237, from the first line), and the painter where they are few (one line on ∗632) and on a sphere, whose copies are few and large', [auto, few, sphere].join('; '));
  ok(lost && !/FAIL/.test(lost), 'and when the graphics chip loses the tiles\' pictures and has them back, they are made anew and the strokes are laid from tiles again, with no change to the drawing', lost);
  ok(errors.length === err0, 'and nothing is logged', errors.slice(err0, err0 + 3).join(' | '));
}, 29);
