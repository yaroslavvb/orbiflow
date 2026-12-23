import { section, errors, ok, waitFrames, baseFor, open, rest } from '../harness.mjs';
import { gvCorner, gvNoUnfold } from '../helpers/gv-corner.mjs';

section('Unfold in the Surface\'s box: each of the seventeen flat surfaces goes from its own figure to its pattern with no jump, and a surface that cannot be unfolded has a gray key', async () => {
  let { ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=o&tab=surface&coat=plane&sv=figure', true, true);
  const err0 = errors.length;
  const us = (pg = P) => pg.evaluate(() => window.orbiflow.unfold.state());
  // (how the first leg goes: a motion where the page's figure is a ball with spikes, a plate laid corner on corner
  // for a kaleidoscope, a motion of its own for a plate with one cone on it (2∗22: the other session's, Tue 8 Dec
  // 2026; 4∗2 and 3∗3: Wed 9 Dec, his notes of Tue 8 Dec, 13:57 and 14:30, "the morphing ... is kind of bad"), a
  // motion of its own for the tube, the band, the ball with a handle and the pouch (Thu 10 Dec 2026, his words that
  // day: "Some of the wallpaper groups: the transition is a little clunky. Make the transition better."), a
  // motion along the pinched seam of 22× (Fri 11 Dec, 18:27), and one for the Klein bottle from the ball with its two
  // pinched caps: the last that cross-faded, until his note of Fri 11 Dec, 20:54, "I need smooth transitions for all examples")
  const LEAD = { 2222: 'morph', 333: 'morph', 442: 'morph', 632: 'morph', '*2222': 'plate', '*333': 'plate', '*442': 'plate', '*632': 'plate', '2*22': 'cone-plate', '3*3': 'cone-plate', '4*2': 'cone-plate', '**': 'tube', '*x': 'band', o: 'handle', '22*': 'pouch', '22x': 'crosscap', xx: 'bottle' };
  const ROLLS = new Set(['tube', 'band', 'handle', 'pouch', 'crosscap', 'bottle']);
  const bad = [], kinds = [], jumps = [], loose = [], out = [], seats = [], said = [], seatSaid = [], beyond = [], beyondSaid = [], smears = [];
  const coneSeats = [], coneSaid = [], coneWide = [], coneWideSaid = [], rollWide = [], rollWideSaid = [], rollSeats = [], rollSeatSaid = [];
  let worstJump = 0;
  for (const sig of ['o', '2222', '**', 'xx', '*x', '22x', '22*', '*2222', '2*22', '333', '442', '632', '3*3', '4*2', '*333', '*442', '*632']) {
    // The ball with a handle is o's explicit figure. The live donut has its own journey.
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=1' + (['o', '**', '2222', '333', '442', '632'].includes(sig) ? '&sv=figure' : '')); await P.reload();
    const up = await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 20000 }).then(() => true, () => false);
    if (!up) { const v = await P.evaluate(() => ({ u: window.orbiflow && window.orbiflow.unfold ? window.orbiflow.unfold.state() : null, s: window.orbiflow && window.orbiflow.state ? { sig: window.orbiflow.state().sig, key: window.orbiflow.state().unfold, main: window.orbiflow.state().main, address: window.orbiflow.state().address } : null, hash: location.hash })); bad.push(`${sig} did not open: ${JSON.stringify(v).slice(0, 420)}`); continue; }
    await waitFrames(P, 2);
    const a = await us();
    // (on its own figure. The frame comes back from the pattern's at a stroke, and that is no motion of the eye: the
    // stage draws the figure sharp at once, its own marks where they belong. Seen Sun 6 Dec 2026, before the stage was
    // told so: one frame drawn with the shutter open across the whole way, the figure's marks up to 130 px off, and
    // held for some 150 ms on a page just loaded.)
    const marksAt = () => P.evaluate(() => ({ wheel: window.orbiflow.stage.wheeling(), at: [...document.querySelectorAll('#labels3 > .fig-label')].map((el) => { const b = el.getBoundingClientRect(); return [b.left, b.top]; }) }));
    await P.evaluate(() => window.orbiflow.unfold.to(0)); await waitFrames(P, 3);
    const quick = await marksAt();
    await rest(P);
    const calm = await marksAt();
    { const d = quick.at.length === calm.at.length ? Math.max(0, ...quick.at.map((q, i) => Math.hypot(q[0] - calm.at[i][0], q[1] - calm.at[i][1]))) : 1e9; if (quick.wheel || d > 1) smears.push(`${sig}: ${quick.wheel ? 'the shutter open, ' : ''}the figure's marks ${d > 1e8 ? 'not the same in number' : d.toFixed(0) + ' px from where they stand at rest'}`); }
    const seat = await P.evaluate(() => {
      const c = document.getElementById('c3').getBoundingClientRect(), norm = (s) => String(s).replace(/\s+/g, '');
      const labs = [...document.querySelectorAll('#labels3 > .fig-label')].filter((el) => getComputedStyle(el).visibility !== 'hidden').map((el) => { const m = el.querySelector('.fig-mark') || el, r = m.getBoundingClientRect(); return { x: r.left + r.width / 2 - c.left, y: r.top + r.height / 2 - c.top, col: norm(getComputedStyle(el).color) }; });
      const u = window.orbiflow.unfold.state();
      let worst = 0, n = 0;
      for (const m of u.marks) { const like = labs.filter((l) => l.col === norm(m.fill)); if (!like.length) continue; n++; worst = Math.max(worst, Math.min(...like.map((l) => Math.hypot(l.x - m.x, l.y - m.y)))); }
      // (the figure's own points, as the stage holds and sees them: the tips of a ball's spikes, a plate's corners)
      const S3 = window.orbiflow.stage, P3 = S3.pose, one = P3 && P3.pieces && P3.pieces.length === 1 ? P3.pieces[0] : null;
      let pts = [];
      if (one && one.shape === 'plate' && one.plate) pts = (one.plate.cornerPts || []).filter((cp) => !cp.ideal).map((cp) => [one.c[0] + cp.p[0], one.c[1] + cp.p[1], one.c[2] + cp.p[2]]).concat((one.plate.interiorCones || []).map((ic) => [one.c[0] + ic.tip[0], one.c[1] + ic.tip[1], one.c[2] + ic.tip[2]]));
      else if (one && one.ends) pts = one.ends.filter((e) => e.kind === 'spike').map((e) => [one.c[0] + (one.R + e.h) * e.dir[0], one.c[1] + (one.R + e.h) * e.dir[1], one.c[2] + (one.R + e.h) * e.dir[2]]);
      const px = pts.map((p) => S3.project(p));
      let far = 0, lone = 0;
      for (const m of u.marks) far = Math.max(far, px.length ? Math.min(...px.map((q) => Math.hypot(q.x - m.x, q.y - m.y))) : 1e9);
      for (const q of px) lone = Math.max(lone, u.marks.length ? Math.min(...u.marks.map((m) => Math.hypot(q.x - m.x, q.y - m.y))) : 1e9);
      return { n, worst, marks: u.marks.length, labs: labs.length, px: Math.min(u.box[0], u.box[1]), pts: px.length, far, lone, moving: window.orbiflow.state().moving };
    });
    const r = await P.evaluate(() => {
      const U = window.orbiflow.unfold, el = (id) => document.getElementById(id);
      // (the stage holds the frame the view asks for: its camera's own target and radius)
      const held = (u) => { const c = window.orbiflow.stage.camera(); return !!c && !!u.frame && Math.hypot(c.target[0] - u.frame.c[0], c.target[1] - u.frame.c[1], c.target[2] - u.frame.c[2]) < 1e-6 * u.frame.r && Math.abs(c.radius - u.frame.r) < 1e-6 * u.frame.r; };
      const strip = el('unf-nav').getBoundingClientRect().top - el('unfc').getBoundingClientRect().top;
      const at = (j) => { U.to(j); const u = U.state(); return { j: u.j, w: u.w, t: u.t, tile: u.tile, page: u.page, guest: u.guest, r: u.frame.r, c: u.frame.c, bad: u.nonFinite, held: held(u), stop: u.stop, n: u.marks.length, low: Math.max(0, ...u.marks.map((m) => m.y - strip)), side: Math.max(0, ...u.marks.map((m) => Math.max(-m.x, m.x - u.box[0], -m.y))) }; };
      const b = at(0), u0 = U.state(), sameHome = Math.hypot(b.c[0] - u0.home.c[0], b.c[1] - u0.home.c[1], b.c[2] - u0.home.c[2]) < 1e-9 * u0.home.r && Math.abs(b.r - u0.home.r) < 1e-9 * u0.home.r;
      // (no jump where one part of the journey gives way to the next: the frame a hair before and a hair after)
      const e = 1e-4, A = u0.a, cuts = [[0, e], [A * u0.lam - e, A * u0.lam + e], [A - e, A + e], [1 - e, 1]];
      let jump = 0;
      for (const [x, y] of cuts) { const p = at(x), q = at(y); jump = Math.max(jump, Math.abs(Math.log(q.r / p.r)), Math.hypot(q.c[0] - p.c[0], q.c[1] - p.c[1], q.c[2] - p.c[2]) / p.r); }
      const m = at(0.3), tile = at(A), mid = at(0.75), end = at(1);
      return { b, sameHome, jump, m, tile, mid, end, a: A, lam: u0.lam, lead: u0.lead, ticks: u0.ticks.filter((t) => t.main).map((t) => t.label).join(' | ') };
    });
    const want = LEAD[sig], kal = want === 'plate';
    if (want === 'cone-plate' || ROLLS.has(want)) {
      // (the sheet as it comes up, a fifth of the way through the leg: it has not moved yet. How wide and how tall
      // the picture's ink is then, against the figure's own a moment before: a sheet that began as a disc wider than
      // the plate, as 2∗22's did until Wed 9 Dec 2026, is seen here)
      const span = async (alone = false) => {
        // (alone: the sheet with the page's figure put out of sight under it, which else fills what the sheet leaves bare.
        // The page's marks are out of sight both times: each stands a little beyond its point, outside the outline that is
        // measured here, and since Sat 12 Dec 2026 it has its feature's colour, where it was a gray and so no ink)
        const away = alone ? ['c3', 'labels3'] : ['labels3'];
        await P.evaluate((ids) => { for (const id of ids) { const el = document.getElementById(id); el.dataset.was = el.style.visibility; el.style.visibility = 'hidden'; for (const c of id === 'labels3' ? el.children : []) { c.dataset.was = c.style.visibility; c.style.visibility = 'hidden'; } } }, away);
        const shot = (await P.locator('#stage3').screenshot()).toString('base64');
        await P.evaluate((ids) => { for (const id of ids) { const el = document.getElementById(id); for (const c of [el, ...(id === 'labels3' ? el.children : [])]) { c.style.visibility = c.dataset.was || ''; delete c.dataset.was; } } }, away);
        return P.evaluate(async (b64) => {
          const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
          const W = img.width, H = img.height, o = document.createElement('canvas'); o.width = W; o.height = H;
          const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
          const box = document.getElementById('stage3').getBoundingClientRect(), k = H / box.height;
          // (above the view's strip of keys; ink is what has a colour: the ground and the page's keys are grays)
          const top = Math.floor((document.getElementById('unf-nav').getBoundingClientRect().top - box.top) * k) - 4;
          const d = g.getImageData(0, 0, W, top).data;
          let x0 = W, x1 = -1, y0 = top, y1 = -1, sand = 0, n = 0;
          for (let y = 0; y < top; y++) for (let x = 0; x < W; x++) {
            const i = 4 * (y * W + x), R = d[i], G = d[i + 1], B = d[i + 2];
            if (Math.max(R, G, B) - Math.min(R, G, B) < 40) continue;
            n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
            // (the sheet's other side is a sand: red and green over blue, where its face is a teal and its mirror a red)
            if (R > B + 25 && G > B + 15 && R > 140 && R >= G - 10) sand++;
          }
          return { w: x1 - x0, h: y1 - y0, n, sand };
        }, shot);
      };
      await P.evaluate(() => window.orbiflow.unfold.to(0)); await waitFrames(P, 3);
      const fig = await span();
      await P.evaluate((j) => window.orbiflow.unfold.to(j), 0.2 * r.a * r.lam); await waitFrames(P, 3);
      const up = await span(true), uu = await us();
      await P.evaluate(() => window.orbiflow.unfold.to(0)); await waitFrames(P, 2);
      // (a tube shows its inside through its upper rim, and a pouch through its mouth: the sand of the sheet's other
      // side is theirs to show, a sixth of the picture at most)
      // (and the pouch's mouth is the neck's rim, which the page draws in ink, a gray that is no colour here, and the
      // sheet in its mirror's red: the sheet's ink is wider than the figure's by that rim, a twelfth of the figure)
      const roll = ROLLS.has(want), sandMost = roll ? 0.17 : 0.05, wideMost = want === 'pouch' ? 0.1 : 0.04;
      (roll ? rollWideSaid : coneWideSaid).push(`${sig} ${fig.w}×${fig.h} then ${up.w}×${up.h}, ${(100 * up.n / Math.max(1, fig.n)).toFixed(0)} % of its ink, ${(100 * up.sand / Math.max(1, up.n)).toFixed(0)} % sand`);
      if (!(fig.n > 2000 && up.n > 2000 && uu.guest > 0.5 && Math.abs(up.w - fig.w) < wideMost * fig.w + 4 && Math.abs(up.h - fig.h) < wideMost * fig.h + 4 && up.n > 0.8 * fig.n && up.n < 1.2 * fig.n && up.sand < sandMost * up.n))
        (roll ? rollWide : coneWide).push(`${sig}: the figure's ink is ${fig.w}×${fig.h} px of the picture (${fig.n} px of it), the sheet coming up over it ${up.w}×${up.h} (${up.n} px; the sheet ${uu.guest.toFixed(2)} in), ${(100 * up.sand / Math.max(1, up.n)).toFixed(0)} % of it the sheet's other side`);
    }
    const okA = a.id === sig && a.stop === 'pattern' && a.shown === a.copies && a.copies >= 9 && a.copies <= 65 && a.nonFinite === 0 && a.print === 'shapes' && !!a.stats && a.stats.triangles > 0 && a.page === 0 && a.guest === 1;
    const okB = r.b.j === 0 && r.b.bad === 0 && (kal ? r.b.page === 0 && r.b.guest === 1 && r.b.stop === 'tile' : r.b.page === 1 && r.b.guest === 0 && r.b.stop === 'surface') && r.sameHome;
    const okM = r.m.bad === 0 && (kal ? r.m.w === 1 && r.m.t === 0 && r.m.tile > 0 : r.m.w === 1 && r.m.t > 0 && r.m.t < 1) && r.tile.stop === 'tile' && r.tile.bad === 0 && r.end.stop === 'pattern' && r.end.bad === 0;
    if (!(okA && okB && okM)) bad.push(`${sig}${okA ? '' : ' (at the pattern)'}${okB ? '' : ' (on its figure)'}${okM ? '' : ' (between)'}`);
    if (!(r.lead === want && (kal ? r.a === 0 && r.lam === 0 && r.ticks === 'tile = surface | pattern' : r.a === 0.5 && r.lam > 0.05 && r.lam < 0.6 && r.ticks === 'surface | tile | pattern'))) kinds.push(`${sig}: ${r.lead}, the tile at ${r.a}, the first leg ${r.lam.toFixed(3)} of its half, stops ${r.ticks}`);
    worstJump = Math.max(worstJump, r.jump);
    if (!(r.jump < 0.004)) jumps.push(`${sig} ${(100 * r.jump).toFixed(2)} %`);
    if (!(r.b.held && r.m.held && r.tile.held && r.mid.held && r.end.held)) loose.push(sig);
    for (const [name, v] of [['tile', r.tile], ['pattern', r.end]]) if (v.low > 2 || v.side > 0) out.push(`${sig} at the ${name}: ${v.low.toFixed(0)} px into the strip, ${v.side.toFixed(0)} px out of the box`);
    // (a motion sets every marked point on its feature: the page's own mark stands a little beyond the tip;
    //  a still kaleidoscope plate skips the plain leftover figure leg and opens straight on its painted tile, page === 0: n-1219-130019)
    if (want === 'morph') {
      const tol = 0.012 * seat.px + 1;
      seatSaid.push(`${sig} ${Math.max(seat.far, seat.lone).toFixed(1)}`);
      if (!(seat.pts >= 3 && seat.pts === seat.marks && seat.far < tol && seat.lone < tol && !seat.moving)) seats.push(`${sig}: ${seat.marks} marks for ${seat.pts} points of the figure, a mark ${seat.far.toFixed(1)} px from the nearest and a point ${seat.lone.toFixed(1)} px from the nearest mark, ${tol.toFixed(1)} allowed`);
      // (a ball's spikes have the page's own marks, each a little beyond its point and in its feature's colour)
      { beyondSaid.push(`${sig} ${seat.worst.toFixed(0)}`); if (!(seat.n === seat.marks && seat.labs === seat.marks && seat.worst > 8 && seat.worst < 0.1 * seat.px)) beyond.push(`${sig}: ${seat.n} of ${seat.marks} marks have a mark of the page in their colour (${seat.labs} on the page), the farthest ${seat.worst.toFixed(0)} px from it in a box of ${seat.px}`); }
    } else if (want === 'plate') {
      const n = { '*2222': 4, '*333': 3, '*442': 3, '*632': 3 }[sig];
      if (seat.marks !== n) seats.push(`${sig}: ${seat.marks} marks on the painted tile, expected ${n}`);
    }
    if (want === 'pouch' || want === 'crosscap') {
      // (the two cone points of the pouch and cross-cap on the tips of the ball's two spikes)
      const tol = 0.012 * seat.px + 1;
      rollSeatSaid.push(`${sig} ${Math.max(seat.far, seat.lone).toFixed(1)}`);
      if (!(seat.pts === 2 && seat.pts === seat.marks && seat.far < tol && seat.lone < tol && !seat.moving)) rollSeats.push(`${sig}: ${seat.marks} marks for ${seat.pts} points of the figure, a mark ${seat.far.toFixed(1)} px from the nearest and a point ${seat.lone.toFixed(1)} px from the nearest mark, ${tol.toFixed(1)} allowed`);
    }
    if (want === 'cone-plate') {
      const tol = 0.012 * seat.px + 1;
      coneSaid.push(`${sig} ${Math.max(seat.far, seat.lone).toFixed(1)}`);
      if (!(seat.pts >= 2 && seat.pts === seat.marks && seat.far < tol && seat.lone < tol && !seat.moving)) coneSeats.push(`${sig}: ${seat.marks} marks for ${seat.pts} points of the figure, a mark ${seat.far.toFixed(1)} px from the nearest and a point ${seat.lone.toFixed(1)} px from the nearest mark, ${tol.toFixed(1)} allowed`);
    }
    said.push(`${sig} ${a.shape} ${a.copies}`);
  }
  ok(bad.length === 0, 'each of the seventeen wallpaper groups unfolds in the box: the page\'s own figure in its own frame, the sheet, the tile, the pattern, with no bad point on the way', `(${bad.length ? 'not: ' + bad.join('; ') : said.join('; ')})`);
  ok(kinds.length === 0, 'every one has three places, surface — tile — pattern, the tile in the middle; the four balls with spikes become their sheet by a motion, the four kaleidoscopes\' plates become their tile (a kaleidoscope is not folded: that is its whole first half), the three plates with a cone on them become their sheet by a motion of their own (2∗22: the other session\'s, Tue 8 Dec 2026; 4∗2 and 3∗3 since Wed 9 Dec, where the two figures cross-faded), the tube, the band, the ball with a handle and the pouch (∗∗, ∗×, o, 22∗) by motions of theirs since Thu 10 Dec, the cross-cap (22×) by a motion along the pinched line, and the Klein bottle (××) by one from the ball with its two pinched caps (his note of Fri 11 Dec 2026, 20:54: "I need smooth transitions for all examples"; it faded until then)', kinds.join('; '));
  ok(rollWide.length === 0 && rollWideSaid.length === 6, 'the tube, band, ball with a handle, pouch, cross-cap and bottle (his words of Thu 10 Dec 2026: "Some of the wallpaper groups: the transition is a little clunky. Make the transition better."): as the sheet comes up over the page\'s figure, before it moves, it is that figure\'s own outline: seen alone it is as wide and as tall as the figure was, within a twenty-fifth (the pouch within a tenth: its mouth is the neck\'s rim, which the page draws in ink and the sheet in its mirror\'s red), and covers as much within a fifth', rollWide.length ? rollWide.join('; ') : `(${rollWideSaid.join('; ')})`);
  ok(rollSeats.length === 0 && rollSeatSaid.length === 2, 'on the pouch and the cross-cap both cone points stand on the tips of the ball\'s two spikes as the Surface\'s own camera sees them', rollSeats.length ? rollSeats.join('; ') : `(px apart at most: ${rollSeatSaid.join(', ')})`);
  ok(jumps.length === 0, 'the frame does not jump where one part of the journey gives way to the next (the figure to the sheet, the sheet to the tile, the tile to its copies)', jumps.length ? `(${jumps.join(', ')})` : `(${(100 * worstJump).toFixed(3)} % of the frame at most, a hair before to a hair after)`);
  ok(loose.length === 0, 'and the Surface\'s camera holds the frame the view asks for, at once, at every place', loose.join(' '));
  ok(out.length === 0, 'at the tile and at the pattern the marked points are in the box and above the strip', out.join('; '));
  ok(smears.length === 0, 'from the pattern back to the figure at a stroke (the rail\'s left end, Home, an address): the frame is the figure\'s own at once and the figure is drawn sharp at once, with no smear across the way and its marks where they stand at rest', smears.join('; '));
  ok(seats.length === 0 && seatSaid.length === 4, 'on its figure, a sheet that moves there is laid on it point for point: each marked point of the four pillows and triangles stands on the tip of a spike as the Surface\'s own camera sees it, and no tip is left without one; the four still kaleidoscope plates carry their corner marks straight on the painted tile (n-1219-130019)', seats.length ? seats.join('; ') : `(px apart at most: ${seatSaid.join(', ')})`);
  ok(coneSeats.length === 0 && coneSaid.length === 3, 'a plate with a cone on it (2∗22, 3∗3, 4∗2) is laid point for point too: the sheet\'s cone stands on the tip of the plate\'s cone and each of its corners on a corner of the plate, as the Surface\'s own camera sees them', coneSeats.length ? coneSeats.join('; ') : `(px apart at most: ${coneSaid.join(', ')})`);
  ok(coneWide.length === 0 && coneWideSaid.length === 3, 'and as that sheet comes up over the figure, before it moves, it is the plate\'s own outline and shows the side the figure shows: seen alone it is as wide and as tall as the figure was, within a twenty-fifth, covers as much within a fifth, and none of it is the sand of the sheet\'s other side (his notes of Tue 8 Dec 2026, 13:57 on 2∗22 and 14:30 on 4∗2: "the morphing from that surface to when I start folding, the morphing is kind of bad")', coneWide.length ? coneWide.join('; ') : `(px of the picture: ${coneWideSaid.join('; ')})`);
  ok(beyond.length === 0 && beyondSaid.length === 4, 'and each of those marked points wears the colour of the page\'s own mark of that feature, which the page sets a little beyond the tip', beyond.length ? beyond.join('; ') : `(px from the page's mark, at most: ${beyondSaid.join(', ')})`);
  const none = [];
  // (237 and 2223 stood in this list until Tue 8 Dec 2026: a hyperbolic pillow unfolds now, the section after this one;
  // and ∗532 until Thu 10 Dec 2026: a kaleidoscope of the sphere unfolds on a globe now, the section of that day;
  // and 23∞ until Fri 11 Dec 2026: a surface with a cusp unfolds now, the section of that day)
  // (and the friezes and the rosettes until Fri 11 Dec 2026, his ask of that day: they unfold now, the section of that day.
  // Since then a surface with no unfolding has the key all the same, gray, and it says why: principle 6.)
  // (23f stood in this list too until that day: a surface with a funnel unfolds now, inside its waists;
  // o∞, o∗ and of stood here until n-1214-131309/n-1214-215025 unfolded handles with cusps, mirrors and funnels)
  { const WANT_GONE = new Set(['1', 'ff']);
  for (const sig of ['1', 'o*234', '2345678', 'ff']) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=0.5'); await P.reload();
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }); await waitFrames(P, 2);
    const q = await gvCorner(P);
    // (his note of Fri 11 Dec 2026, 20:38, on •: "clicking the folding button says no symmetry to unfold. In such cases, you can just hide the folding button": a surface that can never be unfolded has no key; one whose unfolding is not made yet has it gray)
    const why = await P.evaluate(() => window.orbiflow.state().unfoldWhy), gone = /^(No symmetry to unfold|All funnel: no tile to unfold|No pattern to unfold into)$/.test(why);
    if (!why || gone !== WANT_GONE.has(sig) || !gvNoUnfold(q, why, gone) || q.key !== null || !q.shut || (await us()).open) none.push(`${sig} ("${why}", the key ${q.unf ? (q.kind === 'zip' ? 'the zipper' : 'there') : 'gone'})`);
  } }
  ok(none.length === 0, 'the bare sphere and a surface that is all funnel can never be unfolded: no Unfold there, on the key or as a switch; a surface with asymmetric mirror corners or 7 cone points (o∗234, 2345678) has no unfolding yet: Unfold is gray there and says so (the last key of the zipper\'s strip, where the one key brings Zip it up); an address cannot open the view on any of them', `(${none.length ? 'wrong: ' + none.join(' ') : '1 and ff no Unfold; o∗234 and 2345678 a gray one'})`);
  // an address read while a view is open: nothing of the page's own goes into the bar until all of it is read (the
  // browser takes each write as it comes: a reload between two of them opens whatever the first one said)
  await P.goto(baseFor() + '#k=' + encodeURIComponent('*2222') + '&tab=surface&coat=plane&unf=1'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 20000 }); await rest(P);
  const wrote = await P.evaluate(async () => {
    const log = [], rs = history.replaceState;
    history.replaceState = function (a, b, u) { log.push(String(u)); return rs.apply(this, arguments); };
    const hop = async (h) => { log.length = 0; location.hash = h; await new Promise((r) => setTimeout(r, 450)); return log.slice(); };
    const a = await hop('k=2*22&tab=surface&coat=plane&unf=1'), aOpen = window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().id === '2*22';
    const b = await hop('k=2*22&tab=surface&coat=plane&zip=0'), bOpen = window.orbiflow.zip.state().open && !window.orbiflow.unfold.state().open;
    const c = await hop('k=333&tab=surface&coat=plane&unf=0.5'), cOpen = window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().id === '333' && !window.orbiflow.zip.state().open;
    history.replaceState = rs;
    return { a, b, c, aOpen, bOpen, cOpen };
  });
  ok(wrote.aOpen && wrote.bOpen && wrote.cOpen && wrote.a.length >= 1 && wrote.a.every((u) => /[&]unf=1(&|$)/.test(u)) && wrote.b.length >= 1 && wrote.b.every((u) => /[&]zip=0(&|$)/.test(u)) && wrote.c.length >= 1 && wrote.c.every((u) => /[&]unf=0\.5(&|$)/.test(u)),
    'while it reads an address that brings a view to a page with a view open, the page writes no address without that view (a reload in that moment would lose it)', `(to Unfold on 2∗22: ${wrote.a.join(' then ')}; to Zip it up: ${wrote.b.join(' then ')}; to Unfold on 333: ${wrote.c.join(' then ')})`);
  await xc.close();

  // reduced motion: nothing moves by itself, a press goes there at once, and it shuts at once
  ({ ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 }, reducedMotion: 'reduce' }, 'k=333&tab=surface&coat=plane&sv=figure', true, true));
  await rest(P);
  await P.click('#unf-open'); await P.waitForFunction(() => window.orbiflow.unfold.state().open); await P.waitForTimeout(900);
  let u = await us();
  const r0 = u.j === 0 && !u.playing && !u.holding && u.plays === 0 && u.still && u.page === 1 && u.guest === 0;
  await P.click('#unf-next'); await waitFrames(P, 3); u = await us();
  const r1 = u.stop === 'tile' && !u.playing && u.next === 'Tile' && u.page === 0 && u.guest === 1;
  const shut = await P.evaluate(() => { document.getElementById('unf-open').click(); return { hidden: document.getElementById('unfview').hidden, closing: window.orbiflow.unfold.state().closing, c3: document.getElementById('c3').style.opacity }; });
  ok(r0 && r1 && shut.hidden && !shut.closing && shut.c3 === '', 'where motion is not wanted it stays on the page\'s figure, the key on goes to the tile at once, and shutting it gives the figure back at once');
  await xc.close();
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 30);
