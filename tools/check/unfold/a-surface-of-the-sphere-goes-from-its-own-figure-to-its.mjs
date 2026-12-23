import path from 'node:path';
import { here, section, errors, ok, waitFrames, baseFor, open, rest } from '../harness.mjs';
import { gvCorner, gvNoUnfold } from '../helpers/gv-corner.mjs';

section('his words of Thu 10 Dec 2026 ("Try to implement unfolding functionality for some other shapes in the catalog"): a surface of the sphere goes from its own figure to its pattern on a globe with no jump: a ball with spikes, a kaleidoscope\'s piece of the sphere, a plate with a cone point', async () => {
  let { ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=532&tab=surface&coat=plane', true, true);
  const err0 = errors.length;
  const us = () => P.evaluate(() => window.orbiflow.unfold.state());
  // [the signature, its key, how the first leg goes, how many tiles cover the globe]. A ball with three spikes becomes
  // its pillow by a motion, and a plate with a cone point and a corner its pouch; a kaleidoscope's tile is set on the
  // page's own piece of the sphere, point on point, and nothing moves ('exact'); a ball with two spikes becomes its lune
  // about its own axis, and a plate with a cone point and no corner closes like a book (both faded until his note of
  // Fri 11 Dec 2026, 20:54: "I need smooth transitions for all examples"). The catalog's twelve, and four that are typed.
  // Sat 12 Dec, 17:38 on ×. Every spherical cross-cap in Famous and a typed one.
  const FAM = (await import(path.join(here, '..', 'src', 'famous-data.js'))).FAMOUS;
  const caps = FAM.entries.filter((e) => e.cat === 'spherical' && e.ascii.endsWith('x')).map((e) => e.ascii);
  const CASES = [
    ...[...caps, '5x'].map((s) => [s, 's:' + s, 'projective', 2 * (parseInt(s, 10) || 1)]),
    ['532', 's:5.3.2', 'morph', 60], ['432', 's:4.3.2', 'morph', 24], ['332', 's:3.3.2', 'morph', 12], ['222', 's:2.2.2', 'morph', 4],
    ['*532', 's:*5.3.2', 'exact', 120], ['*432', 's:*4.3.2', 'exact', 48], ['*332', 's:*3.3.2', 'exact', 24], ['*222', 's:*2.2.2', 'exact', 8], ['*225', 's:*2.2.5', 'exact', 20], ['*', 's:*', 'exact', 2],
    ['3*2', 's:3*2', 'cone-plate', 24], ['2*2', 's:2*2', 'cone-plate', 8],
    ['22', 's:2.2', 'spindle', 2], ['*33', 's:*3.3', 'exact', 6], ['2*', 's:2*', 'cone-plate', 4], ['227', 's:2.2.7', 'morph', 14],
  ];
  const bad = [], kinds = [], jumps = [], loose = [], out = [], said = [], lit = [], litSaid = [], notes = [], seats = [], seatSaid = [], same = [], sameSaid = [];
  let worstJump = 0, worstStep = 0;
  // (the picture's ink: what has a colour, the sheet's teal and sand and its mirrors' red, and not the ground or the
  // page's overlaid controls. How wide and how tall it is, and how much of the box above the view's strip.
  // alone: the sheet with the page's figure put out of sight under it.)
  const inkOf = async (alone = false) => {
    // (the page's marks are out of sight both times: each stands a little beyond its point, outside the outline that is
    // measured here, and since Sat 12 Dec 2026 it has its feature's colour, where it was a gray and so no ink)
    const away = alone ? ['c3', 'labels3'] : ['labels3'];
    await P.evaluate((ids) => { for (const id of ids) { const el = document.getElementById(id); el.dataset.was = el.style.visibility; el.style.visibility = 'hidden'; for (const c of id === 'labels3' ? el.children : []) { c.dataset.was = c.style.visibility; c.style.visibility = 'hidden'; } } }, away);
    // The teal selection outline now sits over #stage3 in wide windows.
    // Preserve the space it reserves for the camera, exclude its ink.
    const shot = (await P.locator('#stage3').screenshot({
      style: '#ctrl-bar, .win-bar, .fps-row { opacity: 0 !important; }',
    })).toString('base64');
    await P.evaluate((ids) => { for (const id of ids) { const el = document.getElementById(id); for (const c of [el, ...(id === 'labels3' ? el.children : [])]) { c.style.visibility = c.dataset.was || ''; delete c.dataset.was; } } }, away);
    return P.evaluate(async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const W = img.width, H = img.height, o = document.createElement('canvas'); o.width = W; o.height = H;
      const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const box = document.getElementById('stage3').getBoundingClientRect(), k = H / box.height;
      const top = Math.floor((document.getElementById('unf-nav').getBoundingClientRect().top - box.top) * k) - 4;
      const d = g.getImageData(0, 0, W, top).data;
      let x0 = W, x1 = -1, y0 = top, y1 = -1, n = 0;
      for (let y = 0; y < top; y++) for (let x = 0; x < W; x++) {
        const i = 4 * (y * W + x);
        if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) < 40) continue;
        n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      return { w: x1 - x0, h: y1 - y0, n, share: n / (W * top), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
    }, shot);
  };
  for (const [sig, key, want, order] of CASES) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=1'); await P.reload();
    const up = await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 30000 }).then(() => true, () => false);
    if (!up) { bad.push(`${sig}: the view did not open`); continue; }
    await waitFrames(P, 3);
    const a = await us(), corner = await gvCorner(P);
    // (at the pattern the copies cover a globe: the picture's ink is round, as wide as it is tall, and a fifth of the box or more)
    const globe = await inkOf();
    litSaid.push(`${sig} ${globe.w}×${globe.h} ${Math.round(100 * globe.share)}`);
    if (!(globe.share > 0.12 && Math.abs(globe.w - globe.h) < 0.03 * globe.w + 3)) lit.push(`${sig}: the ink is ${globe.w}×${globe.h} px, ${Math.round(100 * globe.share)} in a hundred of the box`);
    // (on its own figure: each marked point of the sheet on the figure's own point, as the Surface's camera sees them)
    await P.evaluate(() => window.orbiflow.unfold.to(0)); await waitFrames(P, 3); await rest(P);
    const seat = await P.evaluate(() => {
      const u = window.orbiflow.unfold.state(), S3 = window.orbiflow.stage, P3 = S3.pose, one = P3 && P3.pieces && P3.pieces.length === 1 ? P3.pieces[0] : null;
      let pts = [];
      if (one && one.shape === 'plate' && one.plate) pts = (one.plate.cornerPts || []).filter((cp) => !cp.ideal).map((cp) => [one.c[0] + cp.p[0], one.c[1] + cp.p[1], one.c[2] + cp.p[2]]).concat((one.plate.interiorCones || []).map((ic) => [one.c[0] + ic.tip[0], one.c[1] + ic.tip[1], one.c[2] + ic.tip[2]]));
      else if (one && one.ends) pts = one.ends.filter((e) => e.kind === 'spike').map((e) => [one.c[0] + (one.R + e.h) * e.dir[0], one.c[1] + (one.R + e.h) * e.dir[1], one.c[2] + (one.R + e.h) * e.dir[2]]);
      const px = pts.map((p) => S3.project(p));
      let far = 0, lone = 0;
      for (const m of u.marks) far = Math.max(far, px.length ? Math.min(...px.map((q) => Math.hypot(q.x - m.x, q.y - m.y))) : 1e9);
      for (const q of px) lone = Math.max(lone, u.marks.length ? Math.min(...u.marks.map((m) => Math.hypot(q.x - m.x, q.y - m.y))) : 1e9);
      return { marks: u.marks.length, px: Math.min(u.box[0], u.box[1]), pts: px.length, far, lone, moving: window.orbiflow.state().moving, exact: !!u.leadExact, round: !!(one && one.plate && one.plate.round) };
    });
    {
      const tol = 0.012 * seat.px + 1, n = { '*': 0, x: 0, '2*': 1, '22': 2, '*33': 2 }[sig] ?? (want === 'projective' ? 1 : want === 'cone-plate' ? 2 : 3);
      seatSaid.push(`${sig} ${Math.max(seat.far, seat.lone).toFixed(1)}`);
      if (!(seat.pts === n && seat.pts === seat.marks && seat.far < tol && seat.lone < tol && !seat.moving)) seats.push(`${sig}: ${seat.marks} marks for ${seat.pts} points of the figure (${n} looked for), a mark ${seat.far.toFixed(1)} px from the nearest and a point ${seat.lone.toFixed(1)} px from the nearest mark, ${tol.toFixed(1)} allowed`);
    }
    const r = await P.evaluate(() => {
      const U = window.orbiflow.unfold, el = (id) => document.getElementById(id);
      const held = (u) => { const c = window.orbiflow.stage.camera(); return !!c && !!u.frame && Math.hypot(c.target[0] - u.frame.c[0], c.target[1] - u.frame.c[1], c.target[2] - u.frame.c[2]) < 1e-6 * u.frame.r && Math.abs(c.radius - u.frame.r) < 1e-6 * u.frame.r; };
      const strip = el('unf-nav').getBoundingClientRect().top - el('unfc').getBoundingClientRect().top;
      const at = (j) => { U.to(j); const u = U.state(); return { j: u.j, w: u.w, t: u.t, tile: u.tile, page: u.page, guest: u.guest, r: u.frame.r, c: u.frame.c, bad: u.nonFinite, held: held(u), stop: u.stop, n: u.marks.length, shown: u.shown, low: Math.max(0, ...u.marks.map((m) => m.y - strip)), side: Math.max(0, ...u.marks.map((m) => Math.max(-m.x, m.x - u.box[0], -m.y))) }; };
      const b = at(0), u0 = U.state(), sameHome = Math.hypot(b.c[0] - u0.home.c[0], b.c[1] - u0.home.c[1], b.c[2] - u0.home.c[2]) < 1e-9 * u0.home.r && Math.abs(b.r - u0.home.r) < 1e-9 * u0.home.r;
      // (no jump where one part of the journey gives way to the next: the frame a hair before and a hair after)
      const e = 1e-4, A = u0.a, cuts = [[0, e], [A * u0.lam - e, A * u0.lam + e], [A - e, A + e], [1 - e, 1]];
      let jump = 0;
      for (const [x, y] of cuts) { const p = at(Math.max(0, x)), q = at(Math.min(1, y)); jump = Math.max(jump, Math.abs(Math.log(q.r / p.r)), Math.hypot(q.c[0] - p.c[0], q.c[1] - p.c[1], q.c[2] - p.c[2]) / p.r); }
      // (and along the pattern's half, a hundred steps: the eye backs away, never comes nearer, and by little at a step)
      let back = 0, step = 0, prev = at(A);
      for (let i = 1; i <= 100; i++) { const f = at(A + ((1 - A) * i) / 100); back = Math.max(back, (prev.r - f.r) / prev.r); step = Math.max(step, Math.abs(Math.log(f.r / prev.r))); prev = f; }
      const m = at(0.3), tile = at(A), mid = at(0.75), end = at(1);
      const note = [...document.querySelectorAll('#unf-pop p')].filter((p) => getComputedStyle(p).display !== 'none').map((p) => p.textContent.trim());
      return { b, sameHome, jump, back, step, m, tile, mid, end, a: A, lam: u0.lam, lead: u0.lead, exact: !!u0.leadExact, geo: el('unfview').dataset.geo, fold: el('unfview').dataset.fold, note, ticks: u0.ticks.filter((t) => t.main).map((t) => t.label).join(' | ') };
    });
    const kal = want === 'exact';
    if (kal) {
      // (the sheet as it has come up, the page's figure out of sight under it, against the figure a moment before:
      // the tile stands where the page's piece of the sphere does, so the picture's ink is as wide and as tall)
      await P.evaluate(() => window.orbiflow.unfold.to(0)); await waitFrames(P, 3);
      const fig = await inkOf();
      await P.evaluate((j) => window.orbiflow.unfold.to(j), 0.7 * r.a * r.lam); await waitFrames(P, 3);
      const sheet = await inkOf(true), uu = await us();
      await P.evaluate(() => window.orbiflow.unfold.to(0)); await waitFrames(P, 2);
      // (the dome's mirror is a thick ring round its foot on the figure and a line on the sheet: a fourteenth for it)
      const wide = sig === '*' ? 0.07 : 0.04;
      sameSaid.push(`${sig} ${fig.w}×${fig.h} then ${sheet.w}×${sheet.h}`);
      if (!(fig.n > 2000 && sheet.n > 2000 && uu.guest > 0.9 && Math.abs(sheet.w - fig.w) < wide * fig.w + 4 && Math.abs(sheet.h - fig.h) < wide * fig.h + 4 && Math.abs(sheet.cx - fig.cx) < 0.02 * fig.w + 3 && Math.abs(sheet.cy - fig.cy) < 0.02 * fig.h + 3 && sheet.n > 0.8 * fig.n && sheet.n < 1.2 * fig.n))
        same.push(`${sig}: the figure's ink is ${fig.w}×${fig.h} px about (${fig.cx.toFixed(0)}, ${fig.cy.toFixed(0)}), ${fig.n} px of it; the sheet over it ${sheet.w}×${sheet.h} about (${sheet.cx.toFixed(0)}, ${sheet.cy.toFixed(0)}), ${sheet.n} px (the sheet ${uu.guest.toFixed(2)} in)`);
    }
    const few = order <= 4;
    const okA = a.id === key && corner.key === key && !!corner.unf && corner.unf.hit && a.stop === 'pattern' && a.shown === a.copies && a.copies === order && a.nonFinite === 0 && a.print === 'shapes' && !!a.stats && a.stats.triangles > 0 && a.page === 0 && a.guest === 1;
    const okB = r.b.j === 0 && r.b.bad === 0 && r.b.page === 1 && r.b.guest === 0 && r.sameHome && r.b.stop === 'surface';
    const okM = r.m.bad === 0 && (kal ? r.m.w > 0.55 && r.m.w < 0.65 && r.m.t === 0 : r.m.w === 1 && r.m.t > 0 && r.m.t < 1) && r.tile.stop === 'tile' && r.tile.bad === 0 && r.tile.shown <= 1 && (few ? r.mid.shown >= 1 : r.mid.shown > 1 && r.mid.shown < a.copies) && r.end.stop === 'pattern' && r.end.bad === 0 && r.end.shown === a.copies;
    if (!(okA && okB && okM)) bad.push(`${sig}${okA ? '' : ` (at the pattern: key ${corner.key}, ${a.shown} of ${a.copies} copies for a group of ${order}, print ${a.print})`}${okB ? '' : ' (on its figure)'}${okM ? '' : ` (between: at 0.3 w ${r.m.w} t ${r.m.t}; the tile ${r.tile.stop}, ${r.tile.shown} shown; at 0.75 ${r.mid.shown} shown)`}`);
    const lead = kal ? 'fade' : want;
    if (!(r.lead === lead && r.exact === kal && seat.round === kal && Math.abs(r.a - 0.5) < 1e-9 && (kal ? r.lam === 1 : r.lam > 0.05 && r.lam < 0.6) && r.ticks === 'surface | tile | pattern' && r.geo === 's' && r.fold === (kal ? 'disc' : want === 'projective' ? 'projective' : 'hinge'))) kinds.push(`${sig}: ${r.lead}${r.exact ? ', exact' : ''}, the tile at ${r.a}, the first leg ${r.lam.toFixed(3)} of its half, ${r.ticks}, ${r.geo}/${r.fold}`);
    worstJump = Math.max(worstJump, r.jump); worstStep = Math.max(worstStep, r.step);
    if (!(r.jump < 2e-3 && r.back < 1e-9 && r.step < 0.12)) jumps.push(`${sig} ${(100 * r.jump).toFixed(2)} % at a seam of the journey, ${(100 * r.back).toExponential(1)} % back, ${(100 * r.step).toFixed(1)} % at a step`);
    if (!(r.b.held && r.m.held && r.tile.held && r.mid.held && r.end.held)) loose.push(sig);
    for (const [name, v] of [['tile', r.tile], ['pattern', r.end]]) if (v.low > 2 || v.side > 0) out.push(`${sig} at the ${name}: ${v.low.toFixed(0)} px into the strip, ${v.side.toFixed(0)} px out of the box`);
    if (!(r.note.length === 2 && (kal ? /piece of the sphere edged by mirrors/ : want === 'projective' ? /Opposite points.*matching arrows/ : /sheet of the sphere/).test(r.note[0]) && /globe/.test(r.note[1]) && r.note.join(' ').split(/\s+/).length <= 34 && !r.note.some((t) => /paper|hyperbolic|Poincaré/.test(t)))) notes.push(`${sig}: ${r.note.length} paragraphs, "${(r.note[0] || '').slice(0, 40)}"`);
    said.push(`${sig} ${a.shape} ${a.copies}`);
  }
  ok(bad.length === 0 && ['x', '2x', '3x'].every((s) => caps.includes(s)), 'each spherical case (the catalogue cross-caps, 5×, and the sixteen doubled cells) has the Unfold key and unfolds in the box: the page\'s own figure in its own frame, the sheet, the tile, and as many copies as its group has turns and mirrors, with no bad point on the way', `(${bad.length ? 'not: ' + bad.join('; ') : said.join('; ')})`);
  ok(kinds.length === 0, 'every one has three places, surface — tile — pattern, the tile in the middle; spherical cross-caps move into a projective disc; the five balls with three spikes become their pillow by a motion and the two plates with a cone point and a corner their pouch; the seven kaleidoscopes\' tiles are set on the page\'s own piece of the sphere, which is not folded (that is their whole first half); a ball with two spikes becomes its lune by a motion about its axis, and a plate with a cone point and no corner closes like a book (his note of Fri 11 Dec 2026, 20:54; they faded in on their figure until then)', kinds.join('; '));
  ok(seats.length === 0 && seatSaid.length === 17 + caps.length, 'on its figure the sheet is laid point for point: each cone point of a pillow, a lune or a cross-cap on the tip of a spike, each corner of a kaleidoscope on a corner of the page\'s piece of the sphere, a pouch\'s cone point on the tip of the plate\'s cone and its corner, where it has one, on the plate\'s, as the Surface\'s own camera sees them', seats.length ? seats.join('; ') : `(px apart at most: ${seatSaid.join(', ')})`);
  ok(same.length === 0 && sameSaid.length === 7, 'a kaleidoscope\'s tile stands exactly where the page\'s piece of the sphere does (∗532, ∗432, ∗332, ∗222, ∗225, a lune, the dome of the bare mirror): seen alone it is as wide and as tall as the figure was, within a twenty-fifth (the dome within a fourteenth: its mirror is a thick ring round its foot on the figure, a line on the sheet), in the same place within a fiftieth, and covers as much within a fifth', same.length ? same.join('; ') : `(${sameSaid.join('; ')})`);
  ok(jumps.length === 0, 'the frame does not jump where one part of the journey gives way to the next, and over the pattern the eye backs away without ever coming nearer, by a tenth of the frame at a hundredth of the way at most', jumps.length ? `(${jumps.join('; ')})` : `(${(100 * worstJump).toFixed(3)} % of the frame at most, a hair before to a hair after; ${(100 * worstStep).toFixed(1)} % at a step at most)`);
  ok(loose.length === 0, 'and the Surface\'s camera holds the frame the view asks for, at once, at every place', loose.join(' '));
  ok(out.length === 0, 'at the tile and at the pattern the marked points are in the box and above the strip', out.join('; '));
  ok(lit.length === 0, 'at the pattern the copies cover a globe: the picture\'s ink is as wide as it is tall, within a thirtieth, and an eighth of the box or more (a pillow whose flaps swing far out is seen from further off, and the eye does not come nearer again)', lit.length ? lit.join('; ') : `(px, and in a hundred of the box: ${litSaid.join('; ')})`);
  ok(notes.length === 0, 'the question mark\'s note speaks of a sheet of the sphere, matching arrows on a cross-cap, or a piece of it with a mirror along its edge (half the sphere has one side and no corner: no polygon), and of a globe, and nowhere of a flat surface, the hyperbolic plane or the Poincaré disc', notes.join('; '));

  // -- the key itself: pressed, the surface unfolds by itself to its tile; once more, to its pattern; Escape shuts the view
  await P.goto(baseFor() + '#k=532&tab=surface&coat=plane'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }); await waitFrames(P, 2);
  const c0 = await gvCorner(P);
  await P.click('#unf-open');
  const toTile = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && !u.holding && u.stop === 'tile'; }, null, { timeout: 30000 }).then(() => true, () => false);
  const t1 = await us();
  // (the words for a screen reader: this tile is not flat)
  const words = await P.evaluate(() => ({ cap: document.getElementById('unf-cap').textContent, rail: document.getElementById('unf-range').getAttribute('aria-label') }));
  await P.click('#unf-next');
  const toPattern = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && u.stop === 'pattern'; }, null, { timeout: 40000 }).then(() => true, () => false);
  const t2 = await us(), addr = await P.evaluate(() => window.orbiflow.state().address);
  await P.keyboard.press('Escape'); await waitFrames(P, 3);
  const t3 = await us();
  ok(words.cap === 'The tile on the globe.' && words.rail === 'From the surface, through its tile on the globe, to the pattern' && c0.key === 's:5.3.2' && !!c0.unf && c0.unf.hit && c0.shut && toTile && t1.plays >= 1 && t1.nonFinite === 0 && toPattern && t2.shown === 60 && t2.copies === 60 && /(^|&)unf=1(&|$)/.test(addr) && !t3.open,
    'on 532 the key is in the Surface\'s corner; pressed, the pillow unfolds by itself to its tile on the globe, and a screen reader is told so (no "flat tile"); the key on once more, and its sixty copies cover the globe, and the address says so; Escape shuts the view',
    `("${words.cap}" "${words.rail}"; key ${c0.key}; to the tile: ${toTile}, in ${t1.plays} play${t1.plays === 1 ? '' : 's'}; to the pattern: ${toPattern}, ${t2.shown} of ${t2.copies} copies; ${addr}; open after Escape: ${t3.open})`);
  // The press that used to do nothing. Keep his Peirce chart, Clocks and turned eye.
  await P.goto(baseFor() + '#k=x&chart=peirce&print=clocks&tab=surface&coat=plane&eye=0.911_-0.206_1_0.686'); await P.reload();
  await P.waitForFunction(() => window.orbiflow?.state && !window.orbiflow.state().moving);
  await P.click('#unf-open');
  await P.waitForFunction(() => window.orbiflow.unfold.state().playing);
  const x = await us(), xAddr = await P.evaluate(() => window.orbiflow.state().address);
  await P.keyboard.press('Escape'); await waitFrames(P, 3);
  ok(x.id === 's:x' && x.open && x.lead === 'projective' && x.copies === 2 && /chart=peirce/.test(xAddr) && /print=clocks/.test(xAddr) && /eye=0.911_/.test(xAddr) && !(await us()).open,
    'on × a press starts the projective unfolding and Escape returns to the turned Surface with Peirce and Clocks', xAddr);
  // The bare sphere has no symmetry to unfold. A link must leave the view shut.
  await P.goto(baseFor() + '#k=1&tab=surface&coat=plane&unf=0.5'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }); await waitFrames(P, 2);
  const q = await gvCorner(P), why = await P.evaluate(() => window.orbiflow.state().unfoldWhy);
  ok(why === 'No symmetry to unfold' && gvNoUnfold(q, why, true) && q.key === null && q.shut && !(await us()).open, 'the bare sphere has no Unfold, on the key or as a switch, and an address cannot open its unfolding', `${why} (the key: ${q.unf ? q.kind : 'none'})`);
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
  await xc.close();
}, 22);
