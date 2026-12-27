import { pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, open, rest, inked } from '../harness.mjs';

// ---- his note of Sat 5 Dec 2026, 17:03: "For the rosette view, the dot should just be an infinite Euclidean plane,
// not a circle. Actually, maybe the other rosettes also don't need to be circles. They could be extended to be infinite
// planes". A rosette's fluid is a round pool (it must be, for the group to turn it about its middle), and the picture
// showed the pool whole: a disc of ink in a dark square. The picture is now fitted inside the pool, whatever its shape
// (its corners stand 2.88 from the point, where the ink begins to thin), it is held inside it, and it is not zoomed
// out past it: nothing of the pool's end is seen, and the picture is all plane. (So it opens. Since his note of Sun
// 6 Dec 2026, 12:46, "still I can't zoom out and I can't drag it around", it is zoomed out as far as half size and
// slid as far as a leash: the pool's end is then seen. The section of that note has the rest.)
section('his note of Sat 5 Dec 2026, 17:03: the plain plane\'s picture is a plane, not a circle (a rosette kept by its point opens whole again since his note of Mon 7 Dec 2026, 21:30)', async () => {
  const err0 = errors.length;
  const VIEW = 2.88;
  const desk = { viewport: { width: 1100, height: 800 }, colorScheme: 'dark' }, phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' };
  const jetsUp = (pg) => pg.waitForFunction(() => { const s = window.orbiflow.state(), fl = window.orbiflow.fluid(); return s.print === 'jets' && fl.ready && fl.active && !s.moving && !!window.orbiflow.jets(); }, null, { timeout: 20000 }).then(() => true, () => false);
  // (the picture's frame: its half-width and half-height in the plane's measure, how far the farthest of its corners is from its
  // middle, where the kept point stands in it, and the measure every other flat pattern is fitted by)
  const frame = (pg) => pg.evaluate(() => {
    const h = window.orbiflow.disc.halfE(), s = window.orbiflow.state(), r = document.getElementById('c2').getBoundingClientRect(), m = window.orbiflow.model(), V = m.st.view, c = 3.2, pv = window.orbiflow.paintView();
    const at = m.st.rosette ? [V[0] * c + V[1] * c + V[2], V[3] * c + V[4] * c + V[5]] : [0, 0];
    return { sig: s.sig, print: s.print, zoom: s.zoom, address: s.address, half: h, corner: Math.hypot(Math.max(pv.cx, pv.W - pv.cx), Math.max(pv.cy, pv.H - pv.cy)) / pv.scaleE, over: document.querySelector('main.app').getBoundingClientRect().left < r.right - 100, at, far: Math.hypot(h[0] + Math.abs(at[0]), h[1] + Math.abs(at[1])), flat: window.orbiflow.disc.Rpx() / window.orbiflow.disc.scaleE, box: [r.width, r.height] };
  });
  // (how much of the picture is lit, in parts of a hundred: in each of its four corners, a square 0.18 of its side;
  // in each of nine equal parts; and in all)
  const lit = (pg) => pg.evaluate(() => {
    const sh = window.orbiflow.shot(), d = sh.data, w = sh.w, h = d.length / 4 / w, k = 0.18;
    const part = (x0, y0, x1, y1) => { let n = 0, on = 0; for (let y = Math.floor(y0); y < y1; y += 2) for (let x = Math.floor(x0); x < x1; x += 2) { const i = 4 * (y * w + x); n++; if (Math.max(d[i], d[i + 1], d[i + 2]) > 40) on++; } return (100 * on) / n; };
    const bw = k * w, bh = k * h, nine = [];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) nine.push(part((i * w) / 3, (j * h) / 3, ((i + 1) * w) / 3, ((j + 1) * h) / 3));
    return { corners: [part(0, 0, bw, bh), part(w - bw, 0, w, bh), part(0, h - bh, bw, h), part(w - bw, h - bh, w, h)], nine, all: part(0, 0, w, h) };
  });
  const type = async (pg, text, sig) => {
    await pg.fill('#custom-in', text); await pg.press('#custom-in', 'Enter');
    await pg.waitForFunction((sig) => window.orbiflow.state().sig === sig && !window.orbiflow.state().moving, sig, { timeout: 15000 }).catch(() => null);
    await waitFrames(pg, 3);
  };
  const r0 = (v) => Math.round(v), f4 = (v) => v.toFixed(4);

  // -- the frame: the corners of the picture are 2.88 from its middle, whatever the picture's shape. (Until his
  // note of Mon 7 Dec 2026, 21:30, this was said of ∗5•, and that after ten seconds of its Jets every corner of its
  // picture was lit: a rosette kept by its point opens whole since, a round flower with nothing lit beyond it. The
  // section of that note has it.)
  const { ctx, page: P } = await open(desk, 'k=.', true, true);
  const up = await jetsUp(P);
  const g0 = await frame(P);
  ok(up && g0.sig === '•' && Math.abs(g0.corner - VIEW) < 1e-6 && Math.abs(g0.box[0] - g0.box[1]) > 40 && Math.hypot(g0.at[0], g0.at[1]) < 1e-9 && g0.half[0] < VIEW && g0.half[1] < VIEW,
    'the plain plane\'s picture is fitted by its corners: they stand 2.88 from its middle, which is as far as the ink of its fluid is whole, on a picture that is not square', `(${r0(g0.box[0])} by ${r0(g0.box[1])} px: ${g0.half.map((v) => v.toFixed(3)).join(' by ')} to its sides, ${f4(g0.corner)} to its corners)`);

  // -- and at his wide screens, where the card of controls lies over the picture: the window is all plane there too. (From Wed 16 to Sun 27 Dec 2026 the
  // plain plane stood in the room beside the card, as the round pictures do since then, and was fitted to that: the end of its pool came into the picture,
  // the right corners at 3.8 to 4.2 from its middle, and the last quarter of his laptop's window, and of the iPad's, stood bare: src/open-space.js)
  {
    const at = [];
    for (const { id, viewport } of pickDevices('all').filter((d) => d.viewport.width > 1000)) { await P.setViewportSize(viewport); await P.waitForTimeout(300); await rest(P); at.push({ id, ...(await frame(P)) }); }
    await P.setViewportSize(desk.viewport); await P.waitForTimeout(300); await rest(P);
    ok(at.length >= 5 && at.every((g) => g.over && Math.abs(g.corner - VIEW) < 1e-6),
      'and so it is at each of his wide screens, the laptop and the iPad, in their own windows and in Spacesheep\'s frame, with the card of controls over it: no corner of the window is farther from its middle', `(${at.map((g) => `${g.id}: ${f4(g.corner)}${g.over ? '' : ', and no card over it'}`).join('; ')})`);
  }

  // -- the plain plane: its three jets ink it across. (Looked at eight times in thirteen seconds of them, for the streams come in puffs: at 24 moments six to nine of the nine
  // parts of the picture had ink over a tenth of them, and the whole of it over 23 to 39 in a hundred. Until Sun 27 Dec 2026 this looked once, and asked for seven parts and for
  // 30 in a hundred, which eight of those moments have. Over eight looks each part has it over 24 in a hundred of it or more at some time, and the whole over 28 to 31 on average,
  // where the picture is all plane. With the end of the pool in it the three parts at the right had it over 27, 4 and 0 at the most, and the whole over 24 to 25)
  {
    await type(P, '.', '•'); await jetsUp(P);
    await P.evaluate(() => window.orbiflow.jetsStep(600));
    const looks = [];
    for (let k = 0; k < 8; k++) { await P.evaluate(() => window.orbiflow.jetsStep(100)); await waitFrames(P, 3); looks.push(await lit(P)); }
    const most = looks[0].nine.map((_, i) => Math.max(...looks.map((a) => a.nine[i]))), all = looks.reduce((sum, a) => sum + a.all, 0) / looks.length, g = await frame(P);
    ok(Math.abs(g.corner - VIEW) < 1e-6 && all >= 25 && most.every((v) => v >= 10),
      'the plain plane (•) is a plane too: its three jets ink it across, and none of the nine parts of the picture stays bare (black is left between the streams)', `(the most of each of the nine in thirteen seconds: ${most.map(r0).join(' ')} in a hundred; ${r0(all)} of all on average)`);
  }

  // -- zoomed out: to half size and no further (his note of Sun 6 Dec 2026, 12:46; until then a rosette was not
  // zoomed out past the plane it opens with). On the plain plane; the section of that note has the others.
  {
    const REACH = 0.8 * VIEW, POOL = 0.96 * 3.2;                           // (euclid-rosette.js: ROSETTE_REACH; fluid-domain.js: where a rosette's ink ends)
    await type(P, '.', '•'); await jetsUp(P);
    const z = await P.evaluate(() => window.orbiflow.setZoom(0.25)); await rest(P);
    const g = await frame(P);
    const box = await P.locator('#c2').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const wheel = async (dy, n) => { await P.mouse.move(cx + 100, cy + 40); await P.keyboard.down('Control'); for (let k = 0; k < n; k++) { await P.mouse.wheel(0, dy); await P.waitForTimeout(40); } await P.keyboard.up('Control'); await rest(P); await P.waitForTimeout(200); await rest(P); };
    await wheel(120, 6);
    const out = await frame(P);
    await wheel(-120, 6);
    const inn = await frame(P);
    await wheel(120, 16);
    const back = await frame(P);
    const far = (q) => Math.hypot(q.at[0], q.at[1]);
    ok(z === 0.5 && g.zoom === 0.5 && Math.abs(g.corner - 2 * VIEW) < 1e-6 && Math.min(g.half[0], g.half[1]) > POOL && far(g) < 1e-9 && out.zoom === 0.5 && far(out) < 1e-9 && inn.zoom > 2 && far(inn) > 0.05 && far(inn) <= REACH + 1e-6 && back.zoom === 0.5 && far(back) < 1e-6 && Math.abs(back.corner - 2 * VIEW) < 1e-6,
      'a rosette is zoomed out to half size and no further: zoom 0.25 asked for gives 0.5, where all of the pool is in the picture (its sides further from the point than the pool\'s end), and a pinch out there changes nothing; a pinch in about a place off the middle zooms about that place, and the pinch out again ends at zoom 0.5 with the point back in the middle', `(asked 0.25: ${z}; the picture then ${g.half.map((v) => v.toFixed(3)).join(' by ')} each way, the pool ends ${POOL.toFixed(3)} from the point; pinched in: zoom ${inn.zoom.toFixed(2)}, the point at ${inn.at.map((v) => v.toFixed(3)).join(', ')}; out again: zoom ${back.zoom}, ${back.at.map(f4).join(', ')})`);
    await P.evaluate(() => window.orbiflow.setZoom(1)); await rest(P);
  }

  // -- the picture changes shape while it is zoomed in and moved as far as it goes: the leash is the same for every
  // shape of picture
  {
    const REACH = 0.8 * VIEW, far = (q) => Math.hypot(q.at[0], q.at[1]);
    await P.evaluate(() => window.orbiflow.setZoom(2)); await rest(P);
    const box = await P.locator('#c2').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    // (two drags of 560 px by 360: one is 2.05 of the plane's measure there, and the leash is 2.304)
    for (let n = 0; n < 2; n++) {
      await P.mouse.move(cx, cy); await P.mouse.down();
      for (let k = 1; k <= 40; k++) { await P.mouse.move(cx + 14 * k, cy - 9 * k); await P.waitForTimeout(12); }
      await P.waitForTimeout(250); await P.mouse.up(); await rest(P); await P.waitForTimeout(400); await rest(P);
    }
    const a = await frame(P);
    await P.setViewportSize({ width: 620, height: 900 }); await P.waitForTimeout(500); await rest(P);
    const b = await frame(P);
    await P.setViewportSize({ width: 1100, height: 800 }); await P.waitForTimeout(500); await rest(P);
    const c = await frame(P);
    ok(Math.abs(far(a) - REACH) < 1e-6 && Math.abs(b.box[0] - a.box[0]) > 40 && far(b) <= REACH + 1e-6 && far(c) <= REACH + 1e-6 && b.zoom === 2 && c.zoom === 2,
      'where the picture changes shape (the window made narrow, and wide again) while it is zoomed in and moved as far as it goes, its point is no further from the middle than the leash, which is the same for every shape of picture', `(the point ${f4(far(a))} from the middle; in a picture of ${r0(b.box[0])} by ${r0(b.box[1])} px: ${f4(far(b))}; and back: ${f4(far(c))})`);
    await P.click('#reset2'); await rest(P);
  }

  // -- its other print, the commas, has the same frame; and every other flat pattern is fitted as it was
  {
    await P.evaluate(() => window.orbiflow.setPrint('commas')); await P.waitForFunction(() => window.orbiflow.state().print === 'commas'); await waitFrames(P, 3);
    const c = await frame(P), cInk = await inked(P, 'c2');
    await P.evaluate(() => window.orbiflow.setPrint('jets')); await jetsUp(P);
    const j = await frame(P);
    await type(P, '2222', '2222'); await rest(P);
    const w = await frame(P);
    const zw = await P.evaluate(() => window.orbiflow.setZoom(0.5)); await rest(P);
    const w2 = await frame(P);
    await P.evaluate(() => window.orbiflow.setZoom(1)); await rest(P);
    await type(P, '22i', '22∞'); await rest(P);
    const fz = await frame(P);
    await type(P, '237', '237'); await rest(P);
    await type(P, '3.', '3•'); await jetsUp(P);
    const again = await frame(P);
    ok(Math.abs(c.corner - VIEW) < 1e-6 && cInk > 4 && Math.abs(j.corner - VIEW) < 1e-6 && Math.abs(w.flat - 2.35) < 1e-9 && Math.abs(w.half[1] - 2.5) < 0.02 && zw === 0.5 && w2.zoom === 0.5 && Math.abs(fz.flat - 2.35) < 1e-9 && Math.abs(Math.min(again.half[0], again.half[1]) - 3.2) < 1e-6 && again.zoom === 1,
      'the commas of the plain plane have the frame of its Jets; a wallpaper and a frieze typed after it are fitted as they were (2.5 to the nearer side) and zoom out as they did; and a rosette with a point typed after them opens whole (3.2 to its nearer side)', `(commas: corners at ${f4(c.corner)}; 2222: ${w.half.map((v) => v.toFixed(3)).join(' by ')}, zoom 0.5 asked: ${zw}; 22∞: ${fz.flat.toFixed(3)}; 3•: ${again.half.map((v) => v.toFixed(3)).join(' by ')})`);
  }
  await ctx.close();

  // -- an address that asks for less than half size
  {
    const { ctx: c2, page: A } = await open(desk, 'k=5.&z=0.2', true, true);
    await jetsUp(A);
    const g = await frame(A);
    ok(g.sig === '5•' && g.zoom === 0.5 && Math.abs(Math.min(g.half[0], g.half[1]) - 2 * 3.2) < 1e-6 && Math.hypot(g.at[0], g.at[1]) < 1e-9 && g.address === 'k=5.&print=jets&z=0.5',
      'an address that asks for a rosette zoomed out further than it goes (k=5.&z=0.2) opens it at half size, and the page\'s address says so', `(zoom ${g.zoom}; ${g.address})`);
    await c2.close();
  }

  // -- a phone, and the whole screen: upright and on its side
  {
    const { ctx: c3, page: M } = await open(phone, 'k=.', true, true);
    const upM = await jetsUp(M);
    const g = await frame(M);
    await M.evaluate(() => window.orbiflow.jetsStep(600)); await waitFrames(M, 3);
    const a = await lit(M);
    await M.evaluate(() => window.orbiflow.setFull(true)); await M.waitForTimeout(500); await rest(M);
    const full = await frame(M);
    await M.evaluate(() => window.orbiflow.setFull(false)); await M.waitForTimeout(300);
    ok(upM && Math.abs(g.corner - VIEW) < 1e-6 && a.all >= 8 && Math.abs(full.corner - VIEW) < 1e-6 && full.box[1] > 1.5 * full.box[0] && full.half[1] > 2 * full.half[0] * 0.9,
      'on a phone (390 by 844) the picture of the plain plane is a plane to its corners, with its jets\' ink in it, and on the whole screen, which is tall, its corners are still 2.88 from its middle', `(${r0(a.all)} in a hundred lit after ten seconds; the whole screen ${r0(full.box[0])} by ${r0(full.box[1])} px: ${full.half.map((v) => v.toFixed(3)).join(' by ')}, corners at ${f4(full.corner)})`);
    await c3.close();
    const { ctx: c4, page: L } = await open({ viewport: { width: 1180, height: 820 }, hasTouch: true, colorScheme: 'dark' }, 'k=.', true, true);
    await jetsUp(L);
    await L.evaluate(() => window.orbiflow.setFull(true)); await L.waitForTimeout(600); await rest(L);
    const wide = await frame(L);
    await L.evaluate(() => window.orbiflow.jetsStep(600)); await waitFrames(L, 3);
    const b = await lit(L);
    ok(Math.abs(wide.corner - VIEW) < 1e-6 && wide.box[0] > 1.3 * wide.box[1] && b.all >= 8,
      'on the whole of a wide screen (1180 by 820, a tablet on its side) the picture is a plane to its corners too', `(${r0(wide.box[0])} by ${r0(wide.box[1])} px: ${wide.half.map((v) => v.toFixed(3)).join(' by ')}, corners at ${f4(wide.corner)}; ${r0(b.all)} in a hundred lit after ten seconds)`);
    await c4.close();
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 14);
