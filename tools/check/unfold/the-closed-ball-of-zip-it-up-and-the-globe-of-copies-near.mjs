import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, open, rest } from '../harness.mjs';

// ---- where he was when he spoke of the unevenness, and the figures that were cut. (By the telemetry his iPad had 532 up
// in Unfold at unf=0.973 until 20:34:18 and on the last step of Zip it up from 20:34:39 to 20:35:29, and the note is of
// 20:35:11. Of the ball at the start of Unfold, which is even too since that day, the section above. And "smooth
// transitions for all examples" is meant for a surface that he has cut with the scissors as well.)
section('his note of Fri 11 Dec 2026, 20:35, where he was ("When I spin the sphere, I see the unevenness, so I need a better rendering of the sphere there"): the closed ball of Zip it up and the globe of copies near the end of Unfold are even and whole, whichever way they are turned; and a surface cut with the scissors comes together before it unfolds, with no fade of two shapes', async () => {
  const err0 = errors.length, safari = pickDevices('ipad-safari')[0];
  const { ctx: xc, page: P } = await open({ ...contextOf(safari), hasTouch: false, colorScheme: 'dark' }, 'k=532&print=jets&tab=surface&coat=plane&zip=4', true, true);
  const up = async (hash) => { await P.evaluate((h) => { window.__figure = window.orbiflow.stage.pose; window.location.hash = h; }, '#' + hash); await waitFrames(P, 3); await rest(P); await waitFrames(P, 3); };
  await P.evaluate(() => {
    const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
    window.__read = (id, W = 0) => { const c = document.getElementById(id), w = W || c.width, h = Math.round((w * c.height) / c.width); cv.width = w; cv.height = h; g.clearRect(0, 0, w, h); g.drawImage(c, 0, 0, w, h); return { w, h, d: g.getImageData(0, 0, w, h).data }; };
  });
  // -- the ball of Zip it up, every pair zipped, spun by a hand. A round ball shows the same light at the same place of its
  // round however it is turned, so each place is set against the middle of what it showed at eight turns. On the code
  // before, its light came from flat triangles: the highlight was cut off along the edges of the mesh, and they turned with it.
  const uneven = [], said = [], PLACES = 12000;
  for (const sig of ['532', '432', '2222', '23i']) {
    await up(`k=${sig}&print=jets&tab=surface&coat=plane&zip=9`);
    await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && z.pos === z.steps && !z.busy; }, null, { timeout: 30000 });
    await P.waitForTimeout(300);
    const b = await P.locator('#zipc').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await P.evaluate(() => { window.__light = []; window.__ballAt = null; });
    for (const [dx, dy] of [[0, 0], [160, 20], [-40, 170], [130, -90], [-190, 60], [30, -200], [150, 130], [-120, -110]]) {
      if (dx || dy) {
        await P.mouse.move(x - dx / 2, y - dy / 2); await P.mouse.down();
        for (let k = 1; k <= 6; k++) await P.mouse.move(x - dx / 2 + (dx * k) / 6, y - dy / 2 + (dy * k) / 6);
        await P.waitForTimeout(160); await P.mouse.up();                        // (held still before it is let go: no fling)
        await P.waitForFunction(() => !window.orbiflow.zip.state().spinning, null, { timeout: 10000 });
      }
      await waitFrames(P, 3);
      await P.evaluate(() => {
        // (the still is drawn again in the task that reads it: the step set to itself)
        const Z = window.orbiflow.zip; Z.to(Z.state().pos); const { w, h, d } = window.__read('zipc');
        let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let j = 0; j < h; j += 2) for (let i = 0; i < w; i += 2) if (d[4 * (j * w + i) + 3] > 150) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
        // (the ball's round: by the page's own word, since a cone point stands out of it as a spike from Fri 18 Dec 2026
        //  (zipspike.js); by what is drawn where the page does not say)
        const st = Z.state(), kpx = w / document.getElementById('zipc').getBoundingClientRect().width;
        window.__ballAt = window.__ballAt || (st.ball ? [st.ball.c[0] * kpx, st.ball.c[1] * kpx, st.ball.r * kpx] : [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2]); const [cx, cy, r] = window.__ballAt, G = 60, L = new Float32Array((2 * G + 1) ** 2).fill(-1);
        // (its spikes as they stand at this turn: a place under one, from its foot's round to its tip, is not the ball's own
        //  light, and is left out at every turn)
        const caps = (st.cones || []).filter((c) => c.foot && c.tip).map((c) => ({ ax: c.foot[0] * kpx, ay: c.foot[1] * kpx, bx: c.tip[0] * kpx, by: c.tip[1] * kpx, rad: (Math.sin(c.wide) * (st.ball ? st.ball.r : 0) + 5) * kpx }));
        const under = (px, py) => caps.some((c) => { const vx = c.bx - c.ax, vy = c.by - c.ay, l2 = vx * vx + vy * vy, s = l2 > 0 ? Math.max(0, Math.min(1, ((px - c.ax) * vx + (py - c.ay) * vy) / l2)) : 0; return Math.hypot(px - c.ax - s * vx, py - c.ay - s * vy) < c.rad; });
        for (let i = -G; i <= G; i++) for (let j = -G; j <= G; j++) { if (i * i + j * j > 0.88 * G * G || under(cx + (i * r) / G, cy + (j * r) / G)) continue; let s = 0; for (let a = 0; a < 2; a++) for (let c = 0; c < 2; c++) { const q = 4 * ((Math.round(cy + (j * r) / G) + c) * w + Math.round(cx + (i * r) / G) + a); s += 0.2126 * d[q] + 0.7152 * d[q + 1] + 0.0722 * d[q + 2]; } L[(i + G) * (2 * G + 1) + j + G] = s / 4; }
        window.__light.push(L); window.__ballPx = r;
      });
    }
    const r = await P.evaluate(() => { const A = window.__light, off = []; for (let i = 0; i < A[0].length; i++) { const v = A.map((L) => L[i]).filter((q) => q >= 0).sort((p, q) => p - q); if (v.length < A.length) continue; const m = (v[3] + v[4]) / 2; for (const q of v) off.push(Math.abs(q - m)); } off.sort((p, q) => p - q); return { n: off.length, most99: off[Math.floor(0.99 * off.length)], over2: off.filter((q) => q > 2).length / Math.max(1, off.length), px: window.__ballPx }; });
    said.push(`${sig} ${r.most99.toFixed(1)}, ${(100 * r.over2).toFixed(1)} % of ${r.n}`);
    // (places: 79,528 while the ball was bare; those that a spike never covers in the eight turns are fewer: 18,528 on
    //  2222, with four spikes)
    if (!(r.n > PLACES && r.px > 200 && r.most99 < 2.5 && r.over2 < 0.011)) uneven.push(`${sig}: of ${r.n} places on a ball of ${Math.round(r.px)} px, the light is within ${r.most99.toFixed(1)} of 255 at 99 in a hundred, and off by over 2 at ${(100 * r.over2).toFixed(1)} %`);
  }
  ok(uneven.length === 0 && said.length === 4, 'at the iPad\'s size the closed ball of Zip it up shows one light at one place of its round, whichever way a hand has turned it: on 532, where he spoke, 432, 2222 and 23∞', uneven.length ? uneven.join('; ') : `(of 255, at 99 places in a hundred; places off by over 2, its points among them: ${said.join('; ')})`);

  // -- the globe of copies, at his place of the journey and at its end. Through a crack in a copy the far side of the globe
  // shows, in the sheet's other colour: a speck of teal with sand all round it. (The copies were made piece by piece, each
  // with points of its own along their common edge: hundreds of specks in dashed lines, which came and went as it turned.)
  const specks = [], seen = [];
  for (const [sig, unf] of [['532', 0.973], ['532', 1], ['432', 0.973], ['332', 1], ['3*2', 1]]) {
    await up(`k=${encodeURIComponent(sig)}&print=jets&tab=surface&coat=plane&unf=${unf}`);
    await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && u.drawn && u.tile > 0; }, null, { timeout: 30000 });
    const n = await P.evaluate(async () => {
      const O = window.orbiflow, home = O.stage.view; let all = 0, sheet = 0;
      for (const [az, el] of [[-2.689, -0.439], [0.239, -0.145], [1.4, 0.5], [2.9, 0.1], [-1.1, -0.7]]) {
        O.stage.view = { az, el }; await new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)));
        O.unfold.to(O.unfold.state().j); const { w, h, d } = window.__read('unfc');
        const teal = (i) => d[i + 1] - d[i] > 24 && d[i + 2] - d[i] > 12, sand = (i) => d[i + 3] > 250 && d[i] - d[i + 2] > 30, R = 6;
        for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) {
          const i = 4 * (y * w + x); if (sand(i)) { sheet++; continue; } if (!teal(i)) continue;
          if ([[R, 0], [-R, 0], [0, R], [0, -R], [5, 5], [-5, 5], [5, -5], [-5, -5]].every(([a, b]) => sand(i + 4 * (b * w + a)))) all++;
        }
      }
      O.stage.view = home;
      return { all, sheet };
    });
    seen.push(`${sig} at ${unf}: ${n.all}`);
    if (!(n.all <= 3 && n.sheet > 300000)) specks.push(`${sig} at unf=${unf}: ${n.all} specks of the far side in ${n.sheet} px of the near one`);
  }
  ok(specks.length === 0, 'and the globe of copies has no crack, from five sides, at unf=0.973, where he spun 532, and at the end: 532, 432, 332 and 3∗2', specks.length ? specks.join('; ') : `(specks: ${seen.join('; ')})`);

  // -- a surface that was cut. Cut and Unfold are pressed as he presses them; the other states are put up by their address.
  // At every step of the first leg where two pictures are in sight, the page's figure and the sheet, they are one shape.
  const cut = [], legs = [];
  const leg = (name) => P.evaluate(async (name) => {
    const O = window.orbiflow, U = O.unfold, s = U.state(), end = s.a * s.lam, W = 420, ink = ({ d }) => { const m = new Uint8Array(d.length / 4); for (let i = 0; i < m.length; i++) m[i] = d[4 * i + 3] > 127 ? 1 : 0; return m; };
    let was = null, most = 0, least = 1, both = 0, pieces = 0;
    for (let k = 0; k <= 40; k++) {
      U.to((end * k) / 40); await new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)));
      const u = U.state(); O.stage.render(performance.now()); const A = ink(window.__read('c3', W)); U.to((end * k) / 40); const B = ink(window.__read('unfc', W)), M = new Uint8Array(A.length);
      if (!k) pieces = O.stage.pose.pieces.length;
      let one = 0, all = 0, diff = 0, sum = 0;
      for (let i = 0; i < M.length; i++) { const a = u.page > 0.05 && A[i], b = u.guest > 0.05 && B[i]; M[i] = a || b ? 1 : 0; if (a || b) { all++; if (a && b) one++; } if (was && (M[i] || was[i])) { sum++; if (M[i] !== was[i]) diff++; } }
      if (u.page > 0.15 && u.guest > 0.15) { both++; least = Math.min(least, one / Math.max(1, all)); }
      if (was) most = Math.max(most, diff / Math.max(1, sum));
      was = M;
    }
    const z = U.state();
    return { name, lead: s.lead, secs: s.leadSeconds, gather: s.gatherSeconds || 0, pieces, most, least, both, bad: z.nonFinite, alone: z.page === 0 && z.guest === 1 };
  }, name);
  const judge = (r, parted) => { legs.push(`${r.name} ${r.gather.toFixed(1)} s`); if (!(r.lead !== 'fade' && Math.abs(r.secs - 2.4) < 1e-9 && r.gather > 0.4 && r.pieces === parted && r.both > 0 && r.least > 0.88 && r.most < 0.3 && r.bad === 0 && r.alone)) cut.push(`${r.name}: ${r.lead}, gathered in ${r.gather} s from ${r.pieces} pieces; where both are in sight they share ${(100 * r.least).toFixed(0)} % (${r.both} steps), and ${(100 * r.most).toFixed(0)} % of the outline changes at a step${r.alone ? '' : '; the sheet is not alone at the end'}`); };
  await up('k=3333&print=jets&tab=surface&coat=plane');
  await P.evaluate(() => window.orbiflow.setDecompose(true)); await waitFrames(P, 3);
  await P.click('.feat[data-key="f0"]'); await P.click('.feat[data-key="f1"]'); await P.click('#cut'); await P.waitForTimeout(300); await rest(P);
  const two = await P.evaluate(() => ({ pieces: window.orbiflow.stage.pose.pieces.length, cuts: window.orbiflow.state().cuts.map((c) => [c.len, c.tw].join()).join(' ') }));
  await P.evaluate(() => window.orbiflow.unfold.open(0)); await P.waitForFunction(() => window.orbiflow.unfold.state().drawn, null, { timeout: 30000 });
  judge(await leg('3333 cut in two'), 2);
  await P.evaluate(() => window.orbiflow.unfold.close()); await P.waitForTimeout(500); await waitFrames(P, 3);
  const back = await P.evaluate(() => ({ pieces: window.orbiflow.stage.pose.pieces.length, cuts: window.orbiflow.state().cuts.map((c) => [c.len, c.tw].join()).join(' ') }));
  if (!(two.pieces === 2 && back.pieces === 2 && back.cuts === two.cuts)) cut.push(`shut, 3333 stands in ${back.pieces} pieces (${two.pieces} before), its cuts ${back.cuts} (${two.cuts})`);
  for (const [name, hash, parted, rejoin] of [['twisted', 'k=3333&p=01a.a23&c=2.63392_0.3_1', 2], ['twisted and joined', 'k=3333&p=01a.a23&c=2.63392_0.3_1', 1, true], ['22222 in three', 'k=22222&p=01a.23b.ab4&c=2.12255_0_1/2.12255_0_2', 3], ['222f cut', 'k=222f', 2, 'cut']]) {
    await up(hash + '&print=jets&tab=surface&coat=plane');
    if (rejoin === true) { await P.evaluate(() => window.orbiflow.join(window.orbiflow.state().cuts[0].id)); await P.waitForTimeout(300); await rest(P); }
    if (rejoin === 'cut') { await P.evaluate(() => window.orbiflow.setDecompose(true)); await waitFrames(P, 3); await P.click('.feat[data-key="f0"]'); await P.click('.feat[data-key="f1"]'); await P.click('#cut'); await P.waitForTimeout(300); await rest(P); }
    await P.evaluate(() => window.orbiflow.unfold.open(0)); await P.waitForFunction(() => window.orbiflow.unfold.state().drawn, null, { timeout: 30000 });
    judge(await leg(name), parted);
    await P.evaluate(() => window.orbiflow.unfold.close()); await waitFrames(P, 2);
  }
  ok(cut.length === 0 && legs.length === 5, 'a surface that was cut comes together before its sheet opens, and nothing fades through another shape: 3333 cut with the scissors, twisted, and joined again after the Twist; 22222 in three; 222f cut. Shut, it stands cut as it was', cut.length ? cut.join('; ') : `(together in: ${legs.join('; ')})`);
  await xc.close();
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 30);
