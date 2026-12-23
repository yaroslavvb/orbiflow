import { section, errors, ok, waitFrames, baseFor, open, rest } from '../harness.mjs';
import { gvCorner } from '../helpers/gv-corner.mjs';

section('his note of Tue 8 Dec 2026, 13:54 ("get the unfolding for the hyperbolic surfaces ... get some of the hyperbolic surfaces in the mix"): a hyperbolic pillow, kaleidoscope or pouch goes from its own figure to its pattern in the Poincaré disc with no jump', async () => {
  let { ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=237&tab=surface&coat=plane', true, true);
  const err0 = errors.length;
  const us = () => P.evaluate(() => window.orbiflow.unfold.state());
  // [the signature, its key, how the first leg goes]: a ball with spikes becomes the pillow by a motion, a plate of
  // mirrors its tile, a plate with a cone point and a ball with a neck their pouch (since Fri 11 Dec 2026), and a
  // figure the sheet cannot be laid on point for point fades into it
  const CASES = [['237', 'h:2.3.7', 'morph'], ['2223', 'h:2.2.2.3', 'morph'], ['3333', 'h:3.3.3.3', 'morph'], ['22222', 'h:2.2.2.2.2', 'morph'], ['*237', 'h:*2.3.7', 'plate'], ['*2223', 'h:*2.2.2.3', 'plate'], ['3*4', 'h:3*4', 'cone-plate'], ['23*', 'h:2.3*', 'necks']];
  const bad = [], kinds = [], jumps = [], loose = [], out = [], said = [], lit = [], notes = [];
  const stepMost = 0.12; // the layers have the entire pattern half of the slider
  let worstJump = 0;
  for (const [sig, key, want] of CASES) {
    // (sv=figure: a pillow opens in the print it wears since his note of Tue 22 Dec 2026, 12:28; this is the plain sheet)
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=1' + (want === 'morph' ? '&sv=figure' : '')); await P.reload();
    const up = await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 30000 }).then(() => true, () => false);
    if (!up) { bad.push(`${sig}: the view did not open`); continue; }
    await waitFrames(P, 2);
    const a = await us(), corner = await gvCorner(P);
    // (the pattern as it is seen: how much of the Surface's box is the sheet, sand or teal, and not the ground; by a
    // picture of the box, since a canvas of WebGL cannot be read once it has been shown)
    const shot = (await P.locator('#stage3').screenshot()).toString('base64');
    const ink = await P.evaluate(async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const o = document.createElement('canvas'); o.width = 120; o.height = 96;
      const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 120, 96);
      const d = g.getImageData(0, 0, 120, 96).data; let n = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) > 120) n++;
      return n / (120 * 96);
    }, shot);
    if (!(ink > 0.2)) lit.push(`${sig}: ${Math.round(100 * ink)} in a hundred of the box is the sheet`);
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
      return { b, sameHome, homeR: u0.home.r, jump, back, step, m, tile, mid, end, a: A, lam: u0.lam, lead: u0.lead, geo: el('unfview').dataset.geo, fold: el('unfview').dataset.fold, note, ticks: u0.ticks.filter((t) => t.main).map((t) => t.label).join(' | ') };
    });
    const kal = want === 'plate';
    const okA = a.id === key && corner.key === key && !!corner.unf && corner.unf.hit && a.stop === 'pattern' && a.shown === a.copies && a.copies >= 80 && a.nonFinite === 0 && a.print === 'shapes' && !!a.stats && a.stats.triangles > 0 && a.page === 0 && a.guest === 1;
    // (a still kaleidoscope plate opens at tile = surface with roomWanted() padding so frameFor matches frameOverPattern without a jump)
    const okB = r.b.j === 0 && r.b.bad === 0 && (kal ? r.b.page === 0 && r.b.guest === 1 && r.b.stop === 'tile' && r.b.r >= r.homeR - 1e-9 * r.homeR : r.b.page === 1 && r.b.guest === 0 && r.b.stop === 'surface' && r.sameHome);
    const okM = r.m.bad === 0 && (kal ? r.m.w === 1 && r.m.t === 0 && r.m.tile > 0 : r.m.w === 1 && r.m.t > 0 && r.m.t < 1) && r.tile.stop === 'tile' && r.tile.bad === 0 && r.mid.shown > 1 && r.mid.shown < a.copies && r.end.stop === 'pattern' && r.end.bad === 0 && r.end.shown === a.copies;
    if (!(okA && okB && okM)) bad.push(`${sig}${okA ? '' : ` (at the pattern: key ${corner.key}, ${a.shown} of ${a.copies} copies, print ${a.print})`}${okB ? '' : ' (on its figure)'}${okM ? '' : ' (between)'}`);
    if (!(r.lead === want && (kal ? r.a === 0 && r.lam === 0 && r.ticks === 'tile = surface | pattern' : Math.abs(r.a - 0.5) < 1e-9 && r.ticks === 'surface | tile | pattern') && r.geo === 'h' && r.fold === (kal ? 'disc' : 'hinge'))) kinds.push(`${sig}: ${r.lead}, the tile at ${r.a}, lam ${r.lam}, ${r.ticks}, ${r.geo}/${r.fold}`);
    worstJump = Math.max(worstJump, r.jump);
    if (!(r.jump < 2e-3 && r.back < 1e-9 && r.step < stepMost)) jumps.push(`${sig} ${(100 * r.jump).toFixed(2)} % at a seam of the journey, ${(100 * r.back).toExponential(1)} % back, ${(100 * r.step).toFixed(1)} % at a step`);
    if (!(r.b.held && r.m.held && r.tile.held && r.mid.held && r.end.held)) loose.push(sig);
    for (const [name, v] of [['tile', r.tile], ['pattern', r.end]]) if (v.low > 2 || v.side > 0) out.push(`${sig} at the ${name}: ${v.low.toFixed(0)} px into the strip, ${v.side.toFixed(0)} px out of the box`);
    if (!(r.note.length === 2 && /hyperbolic/.test(r.note[0]) && /Poincaré disc/.test(r.note[1]) && !r.note.some((t) => /paper/.test(t)))) notes.push(`${sig}: ${r.note.length} paragraphs, "${(r.note[0] || '').slice(0, 40)}"`);
    said.push(`${sig} ${a.shape} ${a.copies}`);
  }
  ok(bad.length === 0, 'each of eight hyperbolic surfaces (four pillows, two kaleidoscopes, two pouches) has the Unfold key and unfolds in the box: the page\'s own figure in its own frame, the sheet, the tile, the pattern with every copy out to the rim, with no bad point on the way', `(${bad.length ? 'not: ' + bad.join('; ') : said.join('; ')})`);
  ok(kinds.length === 0, 'every one has three places, surface — tile — pattern, the tile in the middle; the four balls with spikes become their pillow by a motion, the two kaleidoscopes\' plates become their tile, and the two pouches start on their figure, the plate with a cone point and the ball with a neck', kinds.join('; '));
  ok(jumps.length === 0, 'the frame does not jump where one part of the journey gives way to the next, and over the pattern the eye backs away without ever coming nearer, by 12% of the frame at a hundredth of the way at most', jumps.length ? `(${jumps.join('; ')})` : `(${(100 * worstJump).toFixed(3)} % of the frame at most, a hair before to a hair after)`);
  ok(loose.length === 0, 'and the Surface\'s camera holds the frame the view asks for, at once, at every place', loose.join(' '));
  ok(out.length === 0, 'at the tile and at the pattern the marked points are in the box and above the strip', out.join('; '));
  ok(lit.length === 0, 'at the pattern a fifth of the picture\'s box or more is the sheet', lit.join('; '));
  ok(notes.length === 0, 'the question mark\'s note speaks of a sheet of the hyperbolic plane and of the Poincaré disc, and nowhere of a flat surface', notes.join('; '));

  // -- the key itself: pressed, the surface unfolds by itself to its tile; once more, to its pattern; a flat surface's note is as it was
  await P.goto(baseFor() + '#k=2223&tab=surface&coat=plane&sv=figure'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }); await waitFrames(P, 2);
  const c0 = await gvCorner(P);
  await P.click('#unf-open');
  const toTile = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && !u.holding && u.stop === 'tile'; }, null, { timeout: 20000 }).then(() => true, () => false);
  const t1 = await us();
  await P.click('#unf-next');
  const toPattern = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && u.stop === 'pattern'; }, null, { timeout: 30000 }).then(() => true, () => false);
  const t2 = await us(), addr = await P.evaluate(() => window.orbiflow.state().address);
  await P.keyboard.press('Escape'); await waitFrames(P, 3);
  const t3 = await us();
  ok(c0.key === 'h:2.2.2.3' && !!c0.unf && c0.unf.hit && c0.shut && toTile && t1.plays >= 1 && t1.nonFinite === 0 && toPattern && t2.shown === t2.copies && /(^|&)unf=1(&|$)/.test(addr) && !t3.open,
    'on 2223 the key is in the Surface\'s corner; pressed, the pillow unfolds by itself to its flat tile; the key on once more, and its copies make the pattern to the rim, and the address says so; Escape shuts the view',
    `(key ${c0.key}; to the tile: ${toTile}, in ${t1.plays} play${t1.plays === 1 ? '' : 's'}; to the pattern: ${toPattern}, ${t2.shown} of ${t2.copies} copies; ${addr}; open after Escape: ${t3.open})`);
  await P.goto(baseFor() + '#k=2222&tab=surface&coat=plane&unf=0.5'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 20000 }).catch(() => null);
  const flat = await P.evaluate(() => ({ geo: document.getElementById('unfview').dataset.geo, note: [...document.querySelectorAll('#unf-pop p')].filter((p) => getComputedStyle(p).display !== 'none').map((p) => p.textContent.trim()) }));
  ok(flat.geo === 'e' && flat.note.length === 2 && /^A sheet of paper/.test(flat.note[0]) && !flat.note.some((t) => /hyperbolic|Poincaré/.test(t)),
    'a flat surface\'s note is its own: a sheet of paper, two lines, no word of the hyperbolic plane', `(${flat.geo}; ${flat.note.length} paragraphs; "${(flat.note[0] || '').slice(0, 44)}")`);

  // -- n-1213-144039: Unfold inherits the hyperbolic chart selector (disc vs klein), syncs with Pattern, and renders Klein disc across hyperbolic classes
  await P.goto(baseFor() + '#k=3333&print=jets&chart=klein&tab=pattern'); await P.reload();
  await rest(P);
  await P.click('#tab-surface'); await waitFrames(P, 2);
  await P.click('#unf-open');
  const inhUp = await P.waitForFunction(() => window.orbiflow?.unfold?.state()?.open && window.orbiflow.unfold.state().drawn, null, { timeout: 25000 }).then(() => true, () => false);
  await P.evaluate(() => window.orbiflow.unfold.to(0.424));
  await waitFrames(P, 2);
  const inh = await P.evaluate(() => {
    const k = document.getElementById('views-key'), kr = k.getBoundingClientRect();
    const v = window.orbiflow.views(), s = window.orbiflow.state(), u = window.orbiflow.unfold.state();
    const note = [...document.querySelectorAll('#unf-pop p')].filter((p) => getComputedStyle(p).display !== 'none').map((p) => p.textContent.trim());
    return {
      chart: s.chart, uChart: u.chart, nonFinite: u.nonFinite, addr: s.address,
      vis: getComputedStyle(k).display !== 'none' && kr.width > 20 && kr.height > 20,
      vFamily: v.family, vNow: v.now, vIds: v.rows.map((r) => r.id).join(','),
      noteHasKlein: note.some((t) => /Klein disc/.test(t)) && !note.some((t) => /Poincaré disc/.test(t)),
    };
  });
  // Live toggle Klein -> Poincaré via #views-key while Unfold is open
  await P.click('#views-key');
  await P.waitForFunction(() => window.orbiflow.views().open);
  const vList = await P.evaluate(() => window.orbiflow.views().rows.map((r) => r.id).join(','));
  await P.click('#views-rows .views-row[data-view="disc"]');
  await P.waitForFunction(() => window.orbiflow.unfold.state().chart === 'disc');
  await waitFrames(P, 2);
  const toggled = await P.evaluate(() => ({
    chart: window.orbiflow.state().chart,
    uChart: window.orbiflow.unfold.state().chart,
    j: window.orbiflow.unfold.state().j,
    nonFinite: window.orbiflow.unfold.state().nonFinite,
    addr: window.orbiflow.state().address,
  }));
  await P.keyboard.press('Escape'); await waitFrames(P, 2);
  await P.click('#tab-pattern'); await waitFrames(P, 2);
  const patSynced = await P.evaluate(() => window.orbiflow.state().chart);

  // Sweep compacts (3333, *642), handles (oo), cusps (23i), and funnels (f*2) in Klein Unfold at the pattern
  const kBad = [];
  for (const [sig, extra] of [['3333', ''], ['*642', ''], ['oo', '&sv=figure'], ['23i', ''], ['f*2', '']]) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + extra + '&chart=klein&tab=surface&coat=plane&unf=1'); await P.reload();
    const okUp = await P.waitForFunction(() => window.orbiflow?.unfold?.state()?.open && window.orbiflow.unfold.state().drawn, null, { timeout: 25000 }).then(() => true, () => false);
    if (!okUp) { kBad.push(`${sig}: failed to open`); continue; }
    await waitFrames(P, 2);
    const ku = await us();
    if (!(ku.chart === 'klein' && ku.nonFinite === 0 && ku.shown === ku.copies && ku.copies >= 20 && ku.stats?.triangles > 0)) {
      kBad.push(`${sig}: chart=${ku.chart}, bad=${ku.nonFinite}, shown=${ku.shown}/${ku.copies}`);
    }
  }
  ok(inhUp && inh.chart === 'klein' && inh.uChart === 'klein' && inh.nonFinite === 0 && inh.vis && inh.vNow === 'klein' && vList === 'disc,log,band,klein' && inh.noteHasKlein && toggled.chart === 'disc' && toggled.uChart === 'disc' && Math.abs(toggled.j - 0.424) < 1e-3 && toggled.nonFinite === 0 && patSynced === 'disc' && kBad.length === 0,
    'n-1213-144039 / n-1219-125537: Unfold inherits the active hyperbolic chart, shows the Pattern chart selector (disc/log/band + active klein) while open, syncs with Pattern, and renders Klein disc across compacts, handles, cusps, and funnels',
    `(${inh.uChart}, list=${vList}, toggled=${toggled.uChart}@${toggled.j.toFixed(3)}->pat=${patSynced}, bad=${kBad.join('; ') || 'none'})`);

  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
  await xc.close();
}, 14);
